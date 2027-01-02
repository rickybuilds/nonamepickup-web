"use strict";

const { archiveQuery } = require("../lib/matchArchive");
const { matchStars } = require("../lib/roundStars");
const express = require("express");
const {
  loadNnMvpInputs,
  calculateMatchNnMvp,
  calculateMatchEloPerformance,
  persistMatchNnMvp
} = require("../lib/nnMvpStore");
const { canonicalMvpSource } = require("../lib/canonicalMvp");
const { readMatchServers } = require("../lib/matchServers");
const { readMatchBuildings } = require("../lib/matchBuildings");
const { alignKillWeapons } = require("../pickup/killWeaponAlignment");

function createMatchesRouter({
  db,
  cachedFor,
  positiveInt,
  nonNegativeInt,
  maxMatchLimit,
  cleanString,
  dataDir,
  matchColumns,
  loadMatchPlayers,
  serializeMatch,
  sendError,
  logRouteError
}) {
  const router = express.Router();

  // Replay and gameplay clocks have different origins. Reuse the existing
  // identity-based calibration rather than estimating from recording length.
  router.get("/match/:matchId/round/:round/replay-clock", (req, res) => {
    const { matchId, round } = req.params;
    if (!/^[a-z0-9_-]{1,64}$/i.test(matchId) || !/^[12]$/.test(round)) {
      return res.status(400).json({ offsetSeconds: null });
    }
    res.set("Cache-Control", "private, no-cache");
    try {
      const kills = db.prepare(`SELECT session_id,time_ms,steam_id,attacker_steam_id,weapon
        FROM pickup_kill_locations WHERE match_id=? AND round_number=?`).all(matchId, Number(round));
      const events = db.prepare(`SELECT attacker_steam_id,victim_steam_id,event_time_seconds,weapon
        FROM match_kill_events WHERE match_id=? AND round_num=? AND is_enemy_kill=1
          AND COALESCE(is_team_kill,0)=0`).all(matchId, Number(round));
      const alignment = alignKillWeapons(kills, events);
      return res.json({ offsetSeconds: alignment.offsetSeconds });
    } catch (error) {
      logRouteError("[/api/match replay-clock]", error);
      return res.json({ offsetSeconds: null });
    }
  });

  // Keep only common first-page rosters. Refresh on SQLite changes and
  // attach transient live-server associations separately on every read.
  const firstPages = new Map();
  router.get("/matches", (req, res) => {
    try {
      const rawLimit = positiveInt(req.query.limit, 100, 1, maxMatchLimit);
      const offset = nonNegativeInt(req.query.offset, 0, 1_000_000);
      const includePending = req.query.includePending === "1";
      const base = includePending
        ? "WHERE match_type = 'pickup' AND player_format = '4v4' AND expected_players = 8"
        : "WHERE status = 'completed' AND match_type = 'pickup' AND player_format = '4v4' AND expected_players = 8";
      const archive = req.query.archive === "1";
      const { where, order, args } = archiveQuery(archive ? req.query : {}, base);
      const cacheKey = `matches:${rawLimit}:${offset}:${includePending ? 1 : 0}`;

      const load = () => {
        // Search expands both JSON rosters. Count its matches in the same pass.
        const search = archive && !!String(req.query.q || "").trim();
        const sql = `
        SELECT ${matchColumns("m")}${search ? ", COUNT(*) OVER () AS match_count" : ""}
        FROM matches AS m
        ${where}
        ORDER BY ${order}
        LIMIT ? OFFSET ?
      `;
        const rows = db.prepare(sql).all(...args, rawLimit, offset);
        const total = rows[0]?.match_count ?? (search && !offset ? 0 :
          db.prepare(`SELECT COUNT(*) AS c FROM matches AS m ${where}`).get(...args).c);
        const playersByMatch = loadMatchPlayers(rows);
        const out = rows.map(row => serializeMatch(row, playersByMatch));
        return { ok: true, ...(archive ? { archive: true, previewMatch: true } : {}), data: out, count: out.length, total, offset, limit: rawLimit };
      };
      let payload, entry;
      if (!archive && !offset && (rawLimit === 20 || rawLimit === 50)) {
        const version = db.pragma("data_version", { simple: true });
        const changes = db.prepare("SELECT total_changes()").pluck().get();
        entry = firstPages.get(cacheKey);
        if (!entry || entry.version !== version || entry.changes !== changes || Date.now() >= entry.until) {
          entry = { version, changes, until: Date.now() + 10000, payload: load() };
          firstPages.set(cacheKey, entry);
        }
        payload = entry.payload;
      } else {
        payload = archive ? load() : cachedFor(cacheKey, 1000, load);
      }
      const servers = readMatchServers(dataDir);
      const data = payload.data.map(match => {
        const server = servers.get(String(match.id));
        return { ...match, serverKey: server?.serverKey || null, serverIp: server?.serverIp || null };
      });

      res.setHeader("Cache-Control", "public, max-age=1, stale-while-revalidate=2");
      const response = { ...payload, data };
      if (entry) {
        const associations = JSON.stringify(data.map(row => [row.serverKey, row.serverIp]));
        if (associations !== entry.associations) {
          entry.associations = associations;
          entry.gzip = null;
          // Compress during startup preparation, outside the first visitor's request.
          if (req.preparing) entry.gzip = require("node:zlib").gzipSync(JSON.stringify(response), { level: 1 });
        }
        if (entry.gzip && !req.preparing) {
          res.vary("Accept-Encoding");
          if (req.acceptsEncodings("gzip", "identity") === "gzip") {
            return res.type("json").set("Content-Encoding", "gzip").send(entry.gzip);
          }
        }
      }
      res.json(response);
    } catch (e) {
      logRouteError("[/api/matches]", e);
      sendError(res, 500, "matches_failed");
    }
  });

  router.get("/match/:matchId/preview",(req,res)=>matchDetail(req,res,true));
  router.get("/match/:matchId",(req,res)=>matchDetail(req,res,false));
  function matchDetail(req,res,preview){
    try{
      const matchId=cleanString(req.params.matchId,100);

      const row=db.prepare(`
      SELECT ${matchColumns("m")}
      FROM matches m
      WHERE m.match_id=?
      LIMIT 1
    `).get(matchId);

      if(!row)return sendError(res,404,"match_not_found");

      const playersByMatch=loadMatchPlayers([row]);
      const match=serializeMatch(row,playersByMatch);

      const nnInputs=loadNnMvpInputs(db,matchId);
      const playerStats=nnInputs.playerStats;

      const classStats=db.prepare(`
      SELECT
        c.player_key,
        s.steam_id,
        COALESCE(r.display_name,s.display_name,c.player_key) AS display_name,
        c.class_name,
        SUM(c.seconds) AS seconds
      FROM match_player_classes c
      LEFT JOIN match_player_stats s ON s.match_id=c.match_id AND s.player_key=c.player_key
      LEFT JOIN player_steam_ids psi_key ON psi_key.steam_id=c.player_key
      LEFT JOIN player_steam_ids psi_sid ON psi_sid.steam_id=s.steam_id
      LEFT JOIN ratings r ON r.player_id=COALESCE(psi_key.discord_id,psi_sid.discord_id)
      WHERE c.match_id=?
      GROUP BY c.player_key,c.class_name
      ORDER BY seconds DESC
    `).all(matchId);

      const weaponStats=db.prepare(`
      SELECT
        w.player_key,
        s.steam_id,
        COALESCE(r.display_name,s.display_name,w.player_key) AS display_name,
        w.weapon,
        SUM(w.kills) AS kills
      FROM match_player_weapons w
      LEFT JOIN match_player_stats s ON s.match_id=w.match_id AND s.player_key=w.player_key
      LEFT JOIN player_steam_ids psi_key ON psi_key.steam_id=w.player_key
      LEFT JOIN player_steam_ids psi_sid ON psi_sid.steam_id=s.steam_id
      LEFT JOIN ratings r ON r.player_id=COALESCE(psi_key.discord_id,psi_sid.discord_id)
      WHERE w.match_id=?
      GROUP BY w.player_key,w.weapon
      ORDER BY kills DESC
      LIMIT 50
    `).all(matchId);

      let rounds=[];
      let roundPlayerStats=nnInputs.roundPlayerStats;
      const roundClassTimes=db.prepare(`
        SELECT round_num,player_key,class_name,SUM(seconds) AS seconds
        FROM match_player_classes
        WHERE match_id=? AND round_num>0 AND seconds>0
        GROUP BY round_num,player_key,class_name
        ORDER BY seconds DESC
      `).all(matchId);
      let roundMvps=[];
      const flagCarrierKills=nnInputs.flagCarrierKills;
      let capTimeline=[];
      let flagPickups=[];
      let roundWeaponStats=[];
      let killVictims=[];
      try{
        killVictims=db.prepare(`
          WITH pairs AS (
            SELECT round_num, attacker_key AS player_key, attacker_steam_id AS steam_id,
                   MAX(attacker_name) AS display_name, MAX(victim_name) AS victim_name,
                   MAX(victim_key) AS victim_key, MAX(victim_steam_id) AS victim_steam_id,
                   COALESCE(NULLIF(victim_steam_id,''),NULLIF(victim_key,''),victim_name) AS target,
                   COALESCE(is_team_kill,0) AS team_kill, weapon, COUNT(*) AS hits,
                   json_group_array(json_array(event_time_seconds,id,is_flag_carrier_kill,is_conced)) AS events
            FROM match_kill_events
            WHERE match_id=? AND round_num>0 AND (is_enemy_kill=1 OR is_team_kill=1)
              AND (victim_key IS NULL OR victim_key='' OR victim_key<>attacker_key)
              AND (NULLIF(victim_steam_id,'') IS NULL OR attacker_steam_id IS NULL OR victim_steam_id<>attacker_steam_id)
            GROUP BY round_num,attacker_key,attacker_steam_id,team_kill,target,weapon
          )
          SELECT round_num,player_key,steam_id,MAX(display_name) AS display_name,
                 MAX(victim_key) AS victim_key,MAX(victim_steam_id) AS victim_steam_id,
                 MAX(victim_name) AS victim_name,team_kill,SUM(hits) AS kills,
                 json_group_object(weapon,hits) AS weapons,json_group_object(weapon,json(events)) AS events
          FROM pairs
          GROUP BY round_num,player_key,steam_id,team_kill,target
          ORDER BY kills DESC,victim_name
        `).all(matchId).map(row=>{
          const events=Object.entries(JSON.parse(row.events)).flatMap(([weapon,list])=>
            list.map(([time,id,carrier,conced])=>({weapon,time,id,carrier:!!carrier,conced:!!conced}))
          ).sort((a,b)=>(a.time??Infinity)-(b.time??Infinity)||a.id-b.id);
          return {...row,weapons:JSON.parse(row.weapons),events:events.map(({id,...event})=>event)};
        });
      }catch(error){
        if(!String(error.message).includes("no such table"))logRouteError("[match kill victims]",error);
      }
      let roundDamageBuckets=[];
      let damagePairs=[];
      let roundKillBuckets=[];

      // Read the parser events once for both the timeline and player matchups.
      try{
        const damageRows=db.prepare(`
          WITH damage AS MATERIALIZED (
            SELECT json_extract(e.value,'$.round') AS round_num,
                   json_extract(e.value,'$.timeSeconds') AS seconds,
                   json_extract(e.value,'$.playerFrom.steamId') AS steam_id,
                   json_extract(e.value,'$.playerFrom.name') AS display_name,
                   json_extract(e.value,'$.playerFrom.team') AS attacker_team,
                   json_extract(e.value,'$.playerTo.steamId') AS victim_id,
                   json_extract(e.value,'$.playerTo.name') AS victim_name,
                   json_extract(e.value,'$.playerTo.team') AS victim_team,
                   json_extract(e.value,'$.data.value') AS amount
            FROM match_parser_results p, json_each(p.result_json,'$.events') e
            WHERE p.match_id=? AND json_extract(e.value,'$.type')='PlayerDamage'
          ), valid AS (
            SELECT * FROM damage
            WHERE round_num > 0 AND attacker_team IN (1,2) AND victim_team IN (1,2)
              AND CAST(amount AS TEXT) != '' AND CAST(amount AS TEXT) NOT GLOB '*[^0-9]*'
          )
          SELECT round_num, steam_id, display_name, CAST(seconds / 60 AS INTEGER) AS minute,
                 SUM(CAST(amount AS INTEGER)) AS damage, NULL AS victim_id, NULL AS victim_name, NULL AS friendly
          FROM valid WHERE seconds >= 0 AND attacker_team != victim_team
          GROUP BY round_num, steam_id, display_name, CAST(seconds / 60 AS INTEGER)
          UNION ALL
          SELECT round_num,steam_id,display_name,NULL,SUM(CAST(amount AS INTEGER)),
                 victim_id,victim_name,attacker_team=victim_team
          FROM valid
          WHERE CAST(amount AS INTEGER)>0 AND CASE
            WHEN NULLIF(steam_id,'') IS NOT NULL AND NULLIF(victim_id,'') IS NOT NULL
              THEN steam_id<>victim_id
            ELSE display_name<>victim_name END
          GROUP BY round_num,steam_id,display_name,victim_id,victim_name,attacker_team=victim_team
          ORDER BY round_num, minute
        `).all(matchId);
        for(const {minute,victim_id,victim_name,friendly,...row} of damageRows){
          if(minute===null)damagePairs.push({...row,victim_id,victim_name,friendly});
          else roundDamageBuckets.push({...row,minute});
        }
      }catch(damageEventError){
        if(!String(damageEventError?.message||"").includes("no such table")){
          logRouteError("[/api/match/:matchId damage timeline]",damageEventError);
        }
      }

      try{
        roundKillBuckets=db.prepare(`
          SELECT round_num, attacker_key AS player_key, attacker_steam_id AS steam_id,
                 attacker_name AS display_name, CAST(event_time_seconds / 60 AS INTEGER) AS minute,
                 COUNT(*) AS kills
          FROM match_kill_events
          WHERE match_id=? AND round_num>0 AND event_time_seconds>=0
            AND is_enemy_kill=1 AND COALESCE(is_team_kill,0)=0
          GROUP BY round_num, attacker_key, attacker_steam_id, attacker_name, CAST(event_time_seconds / 60 AS INTEGER)
          ORDER BY round_num, minute
        `).all(matchId);
      }catch(killEventError){
        if(!String(killEventError?.message||"").includes("no such table")){
          logRouteError("[/api/match/:matchId kill timeline]",killEventError);
        }
      }

      // Event rows retain round information that match_player_weapons totals lack.
      // Keep the existing full-match weapon response unchanged for other pages.
      try{
        roundWeaponStats=db.prepare(`
          SELECT
            round_num,
            attacker_key AS player_key,
            attacker_steam_id AS steam_id,
            MAX(attacker_name) AS display_name,
            weapon,
            COUNT(*) AS kills
          FROM match_kill_events
          WHERE match_id=? AND round_num>0
            AND is_enemy_kill=1 AND COALESCE(is_team_kill,0)=0
          GROUP BY round_num,attacker_key,attacker_steam_id,weapon
          ORDER BY round_num,kills DESC,player_key,weapon
        `).all(matchId);
      }catch(weaponEventError){
        if(!String(weaponEventError?.message||"").includes("no such table")){
          logRouteError("[/api/match/:matchId round weapons]",weaponEventError);
        }
      }

      try{
        rounds=db.prepare(`
          SELECT
            round_num,
            map_name,
            duration_seconds,
            team1_score,
            team2_score,
            offense_team,
            defense_team
          FROM match_rounds
          WHERE match_id=?
          ORDER BY round_num
        `).all(matchId);
      }catch(roundError){
        const message=String(roundError?.message||"");
        if(!message.includes("no such table")){
          logRouteError("[/api/match/:matchId rounds]",roundError);
        }
      }

      try{
        roundMvps=db.prepare(`
          SELECT
            match_id,
            round_num,
            mvp_display_name,
            mvp_player_key,
            steam_id
          FROM match_round_mvps
          WHERE match_id=?
          ORDER BY round_num
        `).all(matchId);
      }catch(roundError){
        const message=String(roundError?.message||"");
        if(!message.includes("no such table")){
          logRouteError("[/api/match/:matchId round mvps]",roundError);
        }
      }

      try{
        capTimeline=db.prepare(`
          WITH joined_caps AS (
            SELECT
              c.id AS cap_event_id,
              c.team,
              c.cap_num,
              c.time_seconds,
              c.time_text,
              c.score_after,
              c.capper_name AS fallback_capper_name,
              c.capper_steam_id AS fallback_capper_steam_id,
              h.display_name AS hamp_capper_name,
              h.steam_id AS hamp_capper_steam_id,
              h.touches AS hamp_touches,
              ROW_NUMBER() OVER (
                PARTITION BY c.id
                ORDER BY ABS(h.game_time_seconds - c.time_seconds), h.id
              ) AS rn
            FROM match_cap_events c
            LEFT JOIN match_flag_events h
              ON h.match_id = c.match_id
            AND h.source = 'hampalyzer'
            AND h.flag_event_type = 'cap'
            AND h.game_time_seconds BETWEEN c.time_seconds - 45 AND c.time_seconds + 45
            WHERE c.match_id=?
          )
          SELECT
            team,
            cap_num,
            time_seconds,
            time_text,
            score_after,
            COALESCE(hamp_capper_name, fallback_capper_name) AS capper_name,
            COALESCE(hamp_capper_steam_id, fallback_capper_steam_id) AS capper_steam_id,
            hamp_touches AS touches
          FROM joined_caps
          WHERE rn=1
          ORDER BY time_seconds
        `).all(matchId);
      }catch(capEventError){
        const message=String(capEventError?.message||"");
        if(!message.includes("no such table")){
          logRouteError("[/api/match/:matchId cap timeline]",capEventError);
        }
      }

      // Pick one source per round to avoid counting the same pickup from multiple imports.
      try{
        flagPickups=db.prepare(`
          WITH pickups AS (
            SELECT round_num, game_time_seconds, event_time_text, display_name,
                   player_key, steam_id, team, source, id,
                   MIN(CASE source WHEN 'noname' THEN 0 WHEN 'hampalyzer' THEN 1 WHEN 'tfcstats' THEN 2 ELSE 3 END)
                     OVER (PARTITION BY round_num) AS preferred_source_rank
            FROM match_flag_events
            WHERE match_id=? AND source IN ('noname','hampalyzer','tfcstats')
              AND flag_event_type IN ('pickup','player_picked_up_flag')
          )
          SELECT round_num, game_time_seconds, event_time_text, display_name, player_key, steam_id, team, source
          FROM pickups
          WHERE CASE source WHEN 'noname' THEN 0 WHEN 'hampalyzer' THEN 1 WHEN 'tfcstats' THEN 2 ELSE 3 END = preferred_source_rank
          ORDER BY round_num, game_time_seconds, id
        `).all(matchId);
      }catch(flagEventError){
        if(!String(flagEventError?.message||"").includes("no such table")){
          logRouteError("[/api/match/:matchId flag pickups]",flagEventError);
        }
      }

      let stars = new Map();
      try { stars = matchStars(db, matchId, rounds, roundPlayerStats); }
      catch (error) { logRouteError("[match round ratings]", error); }
      const nnMvp=calculateMatchNnMvp(db,matchId,{playerStats,roundPlayerStats,flagCarrierKills});
      const eloPerformance=calculateMatchEloPerformance(db,matchId,{playerStats,roundPlayerStats,flagCarrierKills});
      const mvpSource=canonicalMvpSource(match.created_at);
      if(!preview && mvpSource==="nn"&&String(match.status||"")==="completed"){
        persistMatchNnMvp(db,matchId,nnMvp);
      }

      const matchMvpsByIdentity=new Map();
      for(const mvp of roundMvps){
        const identity=mvp.mvp_player_key||mvp.steam_id||mvp.mvp_display_name||"";
        let matchMvp=matchMvpsByIdentity.get(identity);
        if(!matchMvp){
          matchMvp={
            identity,
            mvp_display_name:mvp.mvp_display_name,
            mvp_player_key:mvp.mvp_player_key,
            steam_id:mvp.steam_id,
            rounds:[]
          };
          matchMvpsByIdentity.set(identity,matchMvp);
        }
        matchMvp.rounds.push(Number(mvp.round_num||0));
      }
      const hampalyzerMatchMvps=Array.from(matchMvpsByIdentity.values());
      const awarded=nnMvp.recorded_winner ?? nnMvp.winner;
      const matchMvps=mvpSource==="nn"
        ?(awarded?[{
          mvp_display_name:awarded.display_name,
          mvp_player_key:awarded.player_key,
          steam_id:awarded.steam_id,
          final_score:awarded.final_score,
          display_score:awarded.display_score,
          rounds:[]
        }]:[])
        :hampalyzerMatchMvps;

      res.json({
        ok:true,
        match:{
          ...match,
          building_stats:readMatchBuildings(db,matchId,logRouteError),
          player_stats:playerStats.map(p=>({
            display_name:p.display_name,
            steam_id:p.steam_id,
            player_key:p.player_key,
            team:p.team,
            main_class:p.main_class,
            kills:Number(p.kills||0),
            deaths:Number(p.deaths||0),
            team_kills:Number(p.team_kills||0),
            damage:Number(p.enemy_damage||0),
            team_damage:Number(p.team_damage||0),
            damage_taken:Number(p.damage_taken||0),
            caps:Number(p.flag_captures||0),
            touches:Number(p.flag_touches||0),
            initial_touches:Number(p.initial_touches||0),
            conc_jumps:Number(p.conc_jumps||0),
            flag_time_seconds:Number(p.flag_time_seconds||0)
          })),
          class_stats:classStats.map(c=>({
          display_name:c.display_name,
          player_key:c.player_key,
          steam_id:c.steam_id,
          class_name:c.class_name,
          seconds:Number(c.seconds||0)
        })),
        weapon_stats:weaponStats.map(w=>({
          display_name:w.display_name,
          player_key:w.player_key,
          steam_id:w.steam_id,
          weapon:w.weapon,
          kills:Number(w.kills||0)
        })),
        kill_victims:killVictims,
        round_weapon_stats:roundWeaponStats.map(w=>({
          round_num:Number(w.round_num),
          player_key:w.player_key,
          steam_id:w.steam_id,
          display_name:w.display_name,
          weapon:w.weapon,
          kills:Number(w.kills)
        })),
        rounds:rounds.map(r=>({
          round_num:Number(r.round_num||0),
          map_name:r.map_name,
          duration_seconds:Number(r.duration_seconds||0),
          team1_score:Number(r.team1_score||0),
          team2_score:Number(r.team2_score||0),
          offense_team:r.offense_team,
          defense_team:r.defense_team
        })),
        round_player_stats:roundPlayerStats.map(p=>({
          nn_rating:stars.get(p) ?? null,
          match_id:p.match_id,
          player_key:p.player_key,
          steam_id:p.steam_id,
          display_name:p.display_name,
          round_num:Number(p.round_num||0),
          team_name:p.team_name,
          role:p.role,
          class_times:roundClassTimes
            .filter(c=>c.round_num===p.round_num && c.player_key===p.player_key)
            .map(({class_name,seconds})=>({class_name,seconds})),
          kills:Number(p.kills||0),
          team_kills:Number(p.team_kills||0),
          conced_kills:Number(p.conced_kills||0),
          sentry_kills:Number(p.sentry_kills||0),
          deaths_by_enemy:Number(p.deaths_by_enemy||0),
          deaths_by_team:Number(p.deaths_by_team||0),
          suicides:Number(p.suicides||0),
          enemy_damage:Number(p.enemy_damage||0),
          team_damage:Number(p.team_damage||0),
          damage_taken_enemy:Number(p.damage_taken_enemy||0),
          damage_taken_team:Number(p.damage_taken_team||0),
          self_damage:Number(p.self_damage||0),
          conc_jumps:Number(p.conc_jumps||0),
          flag_captures:Number(p.flag_captures||0),
          flag_touches:Number(p.flag_touches||0),
          initial_touches:Number(p.initial_touches||0),
          flag_time_seconds:Number(p.flag_time_seconds||0),
          objectives:Number(p.objectives||0),
          toss_percent:Number(p.toss_percent||0)
        })),
        round_mvps:(mvpSource==="nn"?[]:roundMvps).map(mvp=>({
          match_id:mvp.match_id,
          round_num:Number(mvp.round_num||0),
          mvp_display_name:mvp.mvp_display_name,
          mvp_player_key:mvp.mvp_player_key,
          steam_id:mvp.steam_id
        })),
        capTimeline:capTimeline.map(event=>({
          team:event.team,
          cap_num:Number(event.cap_num||0),
          time_seconds:Number(event.time_seconds||0),
          time_text:event.time_text,
          score_after:event.score_after,
		  capper_name:event.capper_name || null,
      capper_steam_id:event.capper_steam_id || null,
      touches:event.touches == null ? null : Number(event.touches)
        })),
        flag_pickups:flagPickups,
        round_damage_buckets:roundDamageBuckets,
        damage_pairs:damagePairs,
        round_kill_buckets:roundKillBuckets,
        match_mvps:matchMvps.map(({identity,...mvp})=>mvp),
        mvp_source:mvpSource,
        nn_mvp:nnMvp,
        elo_performance:eloPerformance
        }
      });
    }catch(e){
      logRouteError("[/api/match/:matchId]",e);
      sendError(res,500,"match_failed");
    }
  }

  router.invalidate = () => { firstPages.clear(); };
  return router;
}

module.exports = { createMatchesRouter };
