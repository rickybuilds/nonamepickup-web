//routes/players.js
"use strict";

const express = require("express");
const { linkedSteamIds, countPlayerMvps, playerMvpMatches, safeTableRead, placeholders, resolvePlayerIdentity,
  OFFICIAL_KILL_CLASS_CONFIDENCES, combatFilters } = require("../lib/playerIdentity");
const { records, primarySteam, teamFor } = require("../lib/playerRecords");

function createPlayersRouter({
  db,
  cleanString,
  positiveInt,
  sendError,
  logRouteError,
  MAX_PLAYER_MATCH_LIMIT,
  matchColumns,
  loadMatchPlayers,
  serializeMatch,
  parseIdList,
  cached
}) {
  const router = express.Router();
  function privateRating(id) {
    return !!db.prepare("SELECT hide_elo FROM user_prefs WHERE player_id=?").get(id)?.hide_elo;
  }
router.get("/players/search",(req,res)=>{
  try{
    const query=cleanString(req.query.q,100);
    const limit=positiveInt(req.query.limit,20,1,100);
    if(!query)return res.json({ok:true,data:[]});

    if(req.query.directory==="1"){
      // Identity search includes alternate Steam links without aggregating match history.
      const data=db.prepare(`
        WITH ${primarySteam}
        SELECT CAST(r.player_id AS TEXT) AS id, COALESCE(r.display_name,r.player_id) AS player,
               ps.steam_id, sp.steam_id64, sp.personaname, sp.avatarmedium, sp.avatarfull
        FROM ratings r
        LEFT JOIN primary_steam ps ON CAST(ps.discord_id AS TEXT)=CAST(r.player_id AS TEXT)
        LEFT JOIN steam_profiles sp ON sp.steam_id=ps.steam_id
        WHERE instr(lower(r.display_name),lower(@q)) OR instr(r.player_id,@q)
           OR CAST(r.player_id AS TEXT) IN (
             SELECT CAST(link.discord_id AS TEXT) FROM player_steam_ids link
             LEFT JOIN steam_profiles profile ON profile.steam_id=link.steam_id
             WHERE instr(lower(link.steam_id),lower(@q)) OR instr(profile.steam_id64,@q)
                OR instr(lower(profile.personaname),lower(@q))
           )
        ORDER BY CASE WHEN CAST(r.player_id AS TEXT)=@q OR lower(r.display_name)=lower(@q) THEN 0
                      WHEN instr(lower(r.display_name),lower(@q))=1 THEN 1 ELSE 2 END,
                 player COLLATE NOCASE, r.player_id
        LIMIT @limit
      `).all({q:query,limit});
      return res.json({ok:true,directory:true,data});
    }
    const escaped=query.replace(/[\\%_]/g,"\\$&");

    const rows=db.prepare(`
      WITH ${primarySteam}
      SELECT
        r.player_id AS id,
        COALESCE(r.display_name,r.player_id) AS player,
        r.rating,
        COALESCE(up.hide_elo,0) AS hide_elo,
        ps.steam_id,
        sp.steam_id64,
        sp.personaname,
        sp.profileurl,
        sp.avatar,
        sp.avatarmedium,
        sp.avatarfull,
        COUNT(DISTINCT m.match_id) AS games,
        ${records.player}
      FROM ratings r
      LEFT JOIN user_prefs up ON up.player_id=r.player_id
      LEFT JOIN primary_steam ps ON CAST(ps.discord_id AS TEXT)=CAST(r.player_id AS TEXT)
      LEFT JOIN steam_profiles sp ON sp.steam_id=ps.steam_id
      LEFT JOIN rating_changes rc ON rc.player_id=r.player_id
      LEFT JOIN matches m ON m.match_id=rc.match_id AND m.status='completed' AND m.match_type='pickup'
      WHERE CAST(r.player_id AS TEXT)=?
         OR LOWER(COALESCE(r.display_name,'')) LIKE LOWER(?) ESCAPE '\\'
      GROUP BY r.player_id
      ORDER BY
        CASE WHEN CAST(r.player_id AS TEXT)=? THEN 0
             WHEN LOWER(COALESCE(r.display_name,''))=LOWER(?) THEN 1
             ELSE 2 END,
        CASE WHEN COALESCE(up.hide_elo,0)=0 THEN r.rating END DESC, r.player_id
      LIMIT ?
    `).all(query,`%${escaped}%`,query,query,limit);

    res.setHeader("Cache-Control","public, max-age=10");
    res.json({
      ok:true,
      data:rows.map(row=>{
        const wins=Number(row.wins||0);
        const losses=Number(row.losses||0);
        const ties=Number(row.ties||0);
        const decided=wins+losses;
        return{
          id:String(row.id),
          player:row.player||String(row.id),
          elo:row.hide_elo?null:row.rating,
          hidden:!!row.hide_elo,
          wins,
          losses,
          ties,
          record:`${wins}-${losses}-${ties}`,
          win_pct:decided?Math.round((wins/decided)*100):0,
          steam_id:row.steam_id||null,
          steam_id64:row.steam_id64||null,
          personaname:row.personaname||null,
          profileurl:row.profileurl||null,
          avatar:row.avatar||null,
          avatarmedium:row.avatarmedium||null,
          avatarfull:row.avatarfull||null
        };
      })
    });
  }catch(error){
    logRouteError("[/api/players/search]",error);
    sendError(res,500,"player_search_failed");
  }
});

router.get("/steam/profile/:discordId",(req,res)=>{
  try{
    const discordId=cleanString(req.params.discordId,100);
    if(!discordId)return sendError(res,400,"invalid_player");

    const profile=db.prepare(`
      SELECT
        psi.discord_id,
        psi.steam_id,
        sp.steam_id64,
        sp.personaname,
        sp.profileurl,
        sp.avatar,
        sp.avatarmedium,
        sp.avatarfull
      FROM player_steam_ids psi
      LEFT JOIN steam_profiles sp ON sp.steam_id=psi.steam_id
      WHERE psi.discord_id=?
        AND psi.is_primary=1
      ORDER BY psi.steam_id
      LIMIT 1
    `).get(discordId);

    if(!profile)return sendError(res,404,"steam_profile_not_found");

    res.setHeader("Cache-Control","public, max-age=300, stale-while-revalidate=3600");
    res.json({
      ok:true,
      data:{
        discord_id:String(profile.discord_id),
        steam_id:profile.steam_id,
        steam_id64:profile.steam_id64||null,
        personaname:profile.personaname||null,
        profileurl:profile.profileurl||null,
        avatar:profile.avatar||null,
        avatarmedium:profile.avatarmedium||null,
        avatarfull:profile.avatarfull||null
      }
    });
  }catch(error){
    logRouteError("[/api/steam/profile/:discordId]",error);
    sendError(res,500,"steam_profile_failed");
  }
});

const tableColumnCache=new Map();
function tableHasColumn(table,column){
  const cacheKey=`${table}:${column}`;
  if(tableColumnCache.has(cacheKey))return tableColumnCache.get(cacheKey);
  let hasColumn=false;
  try{
    hasColumn=db.prepare(`PRAGMA table_info(${table})`).all()
      .some(row=>String(row.name||"")===column);
  }catch(_error){
    hasColumn=false;
  }
  tableColumnCache.set(cacheKey,hasColumn);
  return hasColumn;
}

function timedGranularQuery(label,fn){
  if(process.env.API_TIMING_ALL !== "1") return fn();
  console.time(label);
  try{
    return fn();
  }finally{
    console.timeEnd(label);
  }
}

function ensureGranularIndexes(){
  return null;
}

function killEventSourceConfidence(confidence){
  return OFFICIAL_KILL_CLASS_CONFIDENCES.includes(String(confidence||""))?"official":"uncertain";
}

function mapKillDrilldownRow(row){
  return{
    id:Number(row.id||0),
    matchId:row.match_id,
    map:row.map_name||null,
    created_at:row.created_at||null,
    round:Number(row.round_num||0),
    eventTimeSeconds:row.event_time_seconds===null?null:Number(row.event_time_seconds||0),
    eventTimeText:row.event_time_text||null,
    weapon:row.weapon,
    victim:{
      name:row.victim_name||null,
      key:row.victim_key||null,
      discord_id:row.victim_discord_id||null,
      steam_id:row.victim_steam_id||null,
      team:row.victim_team||null
    },
    attacker:{
      name:row.attacker_name||null,
      team:row.attacker_team||null,
      role:row.attacker_role||null,
      class:row.attacker_class||null,
      classConfidence:row.attacker_class_confidence||null,
      classAttribution:killEventSourceConfidence(row.attacker_class_confidence)
    },
    flags:{
      enemyKill:!!row.is_enemy_kill,
      teamKill:!!row.is_team_kill,
      conced:!!row.is_conced,
      flagCarrierKill:!!row.is_flag_carrier_kill
    },
    sourceConfidence:row.source_confidence||null,
    sourceUrl:row.source_url||null
  };
}

function emptyGranularPayload(identity,granularAvailable=false){
  return{
    player:{
      id:identity.id,
      name:identity.name,
      steam_id:identity.steam_id
    },
    source:{
      table:"match_kill_events",
      granularAvailable,
      officialClassConfidences:OFFICIAL_KILL_CLASS_CONFIDENCES,
      uncertainClassConfidences:[
        "unknown_timeline_gap",
        "victim_name_unresolved"
      ]
    },
    sample:{
      kills:0,
      enemyKills:0,
      teamKills:0,
      concededKills:0,
      flagCarrierKills:0,
      matches:0,
      rounds:0,
      wins:0,
      losses:0,
      ties:0,
      officialClassKills:0,
      uncertainClassKills:0
    },
    classWeapons:[],
    classSummary:[],
    roleClassTime:[],
    filteredFlags:{
      matches:0,
      captures:0,
      touches:0,
      initialTouches:0,
      sentryKills:0
    },
    roleWeapons:[],
    flagCarrierKills:[],
    concededKills:[],
    objectiveSummary:[],
    objectiveClassSummary:[],
    favoriteVictims:[],
    biggestRivals:[],
    aliasHistory:[],
    matchDrilldown:[]
  };
}

// Each summary is synchronous on this connection. Select its event rows once
// so every breakdown can reuse the same request-local snapshot.
let granularSnapshotSequence=0;
function withGranularEventSnapshot(identityWhere,victimWhere,matchFilter,matchParams,includeVictims,timingPrefix,build){
  const prefix="granular_events_"+(++granularSnapshotSequence);
  const attackerTable="temp."+prefix+"_attacker";
  const victimTable="temp."+prefix+"_victim";
  try{
    timedGranularQuery(timingPrefix+":selectEvents",()=>db.prepare(`
      CREATE TEMP TABLE ${attackerTable} AS
      SELECT e.* FROM match_kill_events e
      WHERE ${identityWhere.sql} ${matchFilter}
    `).run(...identityWhere.params,...matchParams));
    if(includeVictims){
      timedGranularQuery(timingPrefix+":selectVictimEvents",()=>db.prepare(`
        CREATE TEMP TABLE ${victimTable} AS
        SELECT e.* FROM match_kill_events e
        WHERE ${victimWhere.sql} ${matchFilter}
      `).run(...victimWhere.params,...matchParams));
    }
    return build(attackerTable,victimTable);
  }finally{
    try{
      db.exec("DROP TABLE IF EXISTS "+attackerTable);
    }finally{
      db.exec("DROP TABLE IF EXISTS "+victimTable);
    }
  }
}

function buildGranularPlayerPayload(identity,options){
  const limit=positiveInt(options.limit,50,1,250);
  const sampleOnly=String(options.sampleOnly||"")==="1";
  const includeSample=sampleOnly||String(options.includeSample||"")==="1";
  const { rivalFilter, eventIdentity, identityWhere, profileVictimWhere, officialWhere,
    matchFilter, matchParams, timingPrefix, totalsScope } = combatFilters(db, cleanString, identity, options);

  return safeTableRead(()=>withGranularEventSnapshot(
    identityWhere,profileVictimWhere,matchFilter,matchParams,!sampleOnly&&!rivalFilter,timingPrefix,
    (attackerTable,victimTable)=>{
    ensureGranularIndexes();
    const sample=includeSample?timedGranularQuery(`${timingPrefix}:sample`,()=>db.prepare(`
      SELECT
        COUNT(*) AS kills,
        COUNT(DISTINCT e.match_id) AS matches,
        COUNT(DISTINCT e.match_id || ':' || e.round_num) AS rounds,
        SUM(CASE WHEN COALESCE(e.is_enemy_kill,0)=1 THEN 1 ELSE 0 END) AS enemyKills,
        SUM(CASE WHEN COALESCE(e.is_team_kill,0)=1 THEN 1 ELSE 0 END) AS teamKills,
        SUM(CASE WHEN e.is_enemy_kill=1 AND COALESCE(e.is_conced,0)=1 THEN 1 ELSE 0 END) AS concededKills,
        SUM(CASE WHEN e.is_enemy_kill=1 AND COALESCE(e.is_flag_carrier_kill,0)=1 THEN 1 ELSE 0 END) AS flagCarrierKills,
        SUM(CASE WHEN ${officialWhere} THEN 1 ELSE 0 END) AS officialClassKills,
        SUM(CASE WHEN NOT (${officialWhere}) THEN 1 ELSE 0 END) AS uncertainClassKills
      FROM ${attackerTable} e
      WHERE ${identityWhere.sql}
        ${matchFilter}
    `).get(
      ...OFFICIAL_KILL_CLASS_CONFIDENCES,
      ...OFFICIAL_KILL_CLASS_CONFIDENCES,
      ...identityWhere.params,
      ...matchParams
    )):null;

    const sampleRecord=includeSample?timedGranularQuery(`${timingPrefix}:sampleRecord`,()=>db.prepare(`
      SELECT
        ${records.sample}
      FROM matches m
      WHERE m.status='completed' AND m.match_type='pickup'
        AND m.match_id IN (
          SELECT DISTINCT e.match_id
          FROM ${attackerTable} e
          WHERE ${identityWhere.sql}
            ${matchFilter}
        )
    `).get(
      eventIdentity.id,
      eventIdentity.id,
      eventIdentity.id,
      eventIdentity.id,
      ...identityWhere.params,
      ...matchParams
    )):null;

    const samplePayload={
      kills:includeSample?Number(sample?.kills||0):null,
      enemyKills:includeSample?Number(sample?.enemyKills||0):null,
      teamKills:includeSample?Number(sample?.teamKills||0):null,
      concededKills:includeSample?Number(sample?.concededKills||0):null,
      flagCarrierKills:includeSample?Number(sample?.flagCarrierKills||0):null,
      matches:includeSample?Number(sample?.matches||0):null,
      rounds:includeSample?Number(sample?.rounds||0):null,
      wins:includeSample?Number(sampleRecord?.wins||0):null,
      losses:includeSample?Number(sampleRecord?.losses||0):null,
      ties:includeSample?Number(sampleRecord?.ties||0):null,
      officialClassKills:includeSample?Number(sample?.officialClassKills||0):null,
      uncertainClassKills:includeSample?Number(sample?.uncertainClassKills||0):null
    };
    if(sampleOnly)return {sample:samplePayload};

    const classWeapons=timedGranularQuery(`${timingPrefix}:classWeapons`,()=>db.prepare(`
      SELECT
        COALESCE(NULLIF(e.attacker_class,''),'Unknown') AS class,
        e.weapon,
        COUNT(*) AS kills,
        COUNT(DISTINCT e.match_id) AS matchesWithKill
      FROM ${attackerTable} e
      WHERE ${identityWhere.sql}
        AND ${officialWhere}
        AND COALESCE(e.is_enemy_kill,1)=1
        ${matchFilter}
      GROUP BY class,e.weapon
      ORDER BY kills DESC,class,e.weapon
      LIMIT ?
    `).all(...identityWhere.params,...OFFICIAL_KILL_CLASS_CONFIDENCES,...matchParams,limit));

    const classSummary=timedGranularQuery(`${timingPrefix}:classSummary`,()=>db.prepare(`
      SELECT
        cm.class,
        COUNT(*) AS matches,
        ${records.sample}
      FROM (
        SELECT DISTINCT
          COALESCE(NULLIF(e.attacker_class,''),'Unknown') AS class,
          e.match_id
        FROM ${attackerTable} e
        WHERE ${identityWhere.sql}
          AND ${officialWhere}
          AND COALESCE(e.is_enemy_kill,1)=1
          ${matchFilter}
      ) cm
      JOIN matches m ON m.match_id=cm.match_id AND m.status='completed' AND m.match_type='pickup'
      GROUP BY cm.class
      ORDER BY matches DESC,cm.class
    `).all(
      eventIdentity.id,
      eventIdentity.id,
      eventIdentity.id,
      eventIdentity.id,
      ...identityWhere.params,
      ...OFFICIAL_KILL_CLASS_CONFIDENCES,
      ...matchParams
    ));

    const classTimeSteamIds=eventIdentity.steamIds.length
      ? eventIdentity.steamIds
      : (eventIdentity.steam_id?[eventIdentity.steam_id]:[]);
    const classesScope = totalsScope("c", attackerTable);
    const classFlagCapturesExpr=tableHasColumn("match_player_classes","flag_captures")
      ? "SUM(COALESCE(c.flag_captures,0))"
      : "0";
    const classFlagTouchesExpr=tableHasColumn("match_player_classes","flag_touches")
      ? "SUM(COALESCE(c.flag_touches,0))"
      : "0";
    const roleClassTime=classTimeSteamIds.length?timedGranularQuery(`${timingPrefix}:roleClassTime`,()=>db.prepare(`
      SELECT
        CASE
          WHEN LOWER(c.class_name) IN ('medic','scout','spy') THEN 'offense'
          WHEN LOWER(c.class_name) IN ('soldier','engineer','demoman','hwguy') THEN 'defense'
          ELSE 'other'
        END AS role,
        c.class_name AS class,
        SUM(c.seconds) AS seconds,
        ${classFlagCapturesExpr} AS flag_captures,
        ${classFlagTouchesExpr} AS flag_touches,
        COUNT(DISTINCT c.match_id) AS matches
      FROM match_player_classes c
      WHERE c.player_key IN (${placeholders(classTimeSteamIds)})
        ${classesScope.sql}
        AND LOWER(c.class_name) IN ('medic','scout','spy','soldier','engineer','demoman','hwguy')
      GROUP BY role,c.class_name
      ORDER BY role,seconds DESC,c.class_name
    `).all(...classTimeSteamIds,...classesScope.params)):[];

    const statsScope = totalsScope("s", attackerTable);
    const statsSteamIds=classTimeSteamIds;
    const canReadFilteredFlags=statsSteamIds.length
      && tableHasColumn("match_player_stats","flag_captures")
      && tableHasColumn("match_player_stats","flag_touches");
    const filteredInitialTouchesExpr=tableHasColumn("match_player_stats","initial_touches")
      ? "SUM(COALESCE(s.initial_touches,0))"
      : "0";
    const filteredFlags=canReadFilteredFlags?timedGranularQuery(`${timingPrefix}:filteredFlags`,()=>db.prepare(`
      SELECT
        COUNT(DISTINCT s.match_id) AS matches,
        SUM(COALESCE(s.flag_captures,0)) AS captures,
        SUM(COALESCE(s.flag_touches,0)) AS touches,
        ${filteredInitialTouchesExpr} AS initial_touches
      FROM match_player_stats s
      WHERE (
          s.player_key IN (${placeholders(statsSteamIds)})
          OR s.steam_id IN (${placeholders(statsSteamIds)})
        )
        ${statsScope.sql}
    `).get(...statsSteamIds,...statsSteamIds,...statsScope.params)):null;

    const roundScope = totalsScope("r", attackerTable);
    const canReadFilteredSentryKills=statsSteamIds.length
      && tableHasColumn("match_player_round_stats","sentry_kills");
    const filteredSentryKills=canReadFilteredSentryKills?timedGranularQuery(`${timingPrefix}:filteredSentryKills`,()=>db.prepare(`
      SELECT
        SUM(COALESCE(r.sentry_kills,0)) AS sentry_kills
      FROM match_player_round_stats r
      WHERE (
          r.player_key IN (${placeholders(statsSteamIds)})
          OR r.steam_id IN (${placeholders(statsSteamIds)})
        )
        ${roundScope.sql}
    `).get(...statsSteamIds,...statsSteamIds,...roundScope.params)):null;

    const roleWeapons=timedGranularQuery(`${timingPrefix}:roleWeapons`,()=>db.prepare(`
      SELECT
        COALESCE(NULLIF(e.attacker_role,''),'unknown') AS role,
        COALESCE(NULLIF(e.attacker_class,''),'Unknown') AS class,
        e.weapon,
        COUNT(*) AS kills
      FROM ${attackerTable} e
      WHERE ${identityWhere.sql}
        AND ${officialWhere}
        AND COALESCE(e.is_enemy_kill,1)=1
        ${matchFilter}
      GROUP BY role,class,e.weapon
      ORDER BY role,kills DESC,class,e.weapon
      LIMIT ?
    `).all(...identityWhere.params,...OFFICIAL_KILL_CLASS_CONFIDENCES,...matchParams,limit));

    const flagCarrierKills=timedGranularQuery(`${timingPrefix}:flagCarrierKills`,()=>db.prepare(`
      SELECT
        COALESCE(NULLIF(e.attacker_class,''),'Unknown') AS class,
        e.weapon,
        COUNT(*) AS kills,
        COUNT(DISTINCT e.match_id) AS matchesWithKill
      FROM ${attackerTable} e
      WHERE ${identityWhere.sql}
        AND ${officialWhere}
        AND e.is_enemy_kill=1 AND COALESCE(e.is_flag_carrier_kill,0)=1
        ${matchFilter}
      GROUP BY class,e.weapon
      ORDER BY kills DESC,class,e.weapon
      LIMIT ?
    `).all(...identityWhere.params,...OFFICIAL_KILL_CLASS_CONFIDENCES,...matchParams,limit));

    const concededKills=timedGranularQuery(`${timingPrefix}:concededKills`,()=>db.prepare(`
      SELECT
        COALESCE(NULLIF(e.attacker_class,''),'Unknown') AS class,
        e.weapon,
        COUNT(*) AS kills,
        COUNT(DISTINCT e.match_id) AS matchesWithKill
      FROM ${attackerTable} e
      WHERE ${identityWhere.sql}
        AND ${officialWhere}
        AND e.is_enemy_kill=1 AND COALESCE(e.is_conced,0)=1
        ${matchFilter}
      GROUP BY class,e.weapon
      ORDER BY kills DESC,class,e.weapon
      LIMIT ?
    `).all(...identityWhere.params,...OFFICIAL_KILL_CLASS_CONFIDENCES,...matchParams,limit));

    const objectiveSummary=timedGranularQuery(`${timingPrefix}:objectiveSummary`,()=>db.prepare(`
      SELECT
        objective,
        COUNT(DISTINCT match_id) AS matches
      FROM (
        SELECT 'flag' AS objective,e.match_id
        FROM ${attackerTable} e
        WHERE ${identityWhere.sql}
          AND ${officialWhere}
          AND e.is_enemy_kill=1 AND COALESCE(e.is_flag_carrier_kill,0)=1
          ${matchFilter}
        UNION ALL
        SELECT 'conced' AS objective,e.match_id
        FROM ${attackerTable} e
        WHERE ${identityWhere.sql}
          AND ${officialWhere}
          AND e.is_enemy_kill=1 AND COALESCE(e.is_conced,0)=1
          ${matchFilter}
      )
      GROUP BY objective
    `).all(
      ...identityWhere.params,
      ...OFFICIAL_KILL_CLASS_CONFIDENCES,
      ...matchParams,
      ...identityWhere.params,
      ...OFFICIAL_KILL_CLASS_CONFIDENCES,
      ...matchParams
    ));

    const objectiveClassSummary=timedGranularQuery(`${timingPrefix}:objectiveClassSummary`,()=>db.prepare(`
      SELECT
        objective,
        class,
        COUNT(DISTINCT match_id) AS matches
      FROM (
        SELECT
          'flag' AS objective,
          COALESCE(NULLIF(e.attacker_class,''),'Unknown') AS class,
          e.match_id
        FROM ${attackerTable} e
        WHERE ${identityWhere.sql}
          AND ${officialWhere}
          AND e.is_enemy_kill=1 AND COALESCE(e.is_flag_carrier_kill,0)=1
          ${matchFilter}
        UNION ALL
        SELECT
          'conced' AS objective,
          COALESCE(NULLIF(e.attacker_class,''),'Unknown') AS class,
          e.match_id
        FROM ${attackerTable} e
        WHERE ${identityWhere.sql}
          AND ${officialWhere}
          AND e.is_enemy_kill=1 AND COALESCE(e.is_conced,0)=1
          ${matchFilter}
      )
      GROUP BY objective,class
      ORDER BY objective,matches DESC,class
    `).all(
      ...identityWhere.params,
      ...OFFICIAL_KILL_CLASS_CONFIDENCES,
      ...matchParams,
      ...identityWhere.params,
      ...OFFICIAL_KILL_CLASS_CONFIDENCES,
      ...matchParams
    ));

    const favoriteVictims=timedGranularQuery(`${timingPrefix}:favoriteVictims`,()=>db.prepare(`
	  WITH victims AS (
		SELECT
		  e.victim_discord_id,
		  e.victim_steam_id,
		  e.victim_key,
		  MAX(e.victim_name) AS victim_name,
		  COUNT(*) AS kills
		FROM ${attackerTable} e
		WHERE ${identityWhere.sql}
		  AND COALESCE(e.is_enemy_kill,1)=1
		  ${matchFilter}
		GROUP BY e.victim_discord_id,e.victim_steam_id,e.victim_key
		ORDER BY kills DESC
		LIMIT 25
	  )
	  SELECT
		v.victim_discord_id,
		v.victim_steam_id,
		v.victim_key,
		COALESCE(
		  NULLIF(r.display_name,''),
		  NULLIF(v.victim_name,''),
		  NULLIF(v.victim_key,''),
		  'Unknown'
		) AS victim_name,
		v.kills
	  FROM victims v
	  LEFT JOIN ratings r
		ON r.player_id = v.victim_discord_id
	  ORDER BY v.kills DESC,victim_name
	`).all(...identityWhere.params,...matchParams));

    const biggestRivals=rivalFilter?[]:timedGranularQuery(`${timingPrefix}:biggestRivals`,()=>db.prepare(`
      WITH rivals AS (
        SELECT
          e.attacker_discord_id,
          e.attacker_steam_id,
          e.attacker_key,
          MAX(e.attacker_name) AS attacker_name,
          COUNT(*) AS kills
        FROM ${victimTable} e
        WHERE ${profileVictimWhere.sql}
          AND COALESCE(e.is_enemy_kill,1)=1
          ${matchFilter}
        GROUP BY e.attacker_discord_id,e.attacker_steam_id,e.attacker_key
        ORDER BY kills DESC
        LIMIT 25
      )
      SELECT
        r.attacker_discord_id,
        r.attacker_steam_id,
        r.attacker_key,
        COALESCE(
          NULLIF(p.display_name,''),
          NULLIF(r.attacker_name,''),
          NULLIF(r.attacker_key,''),
          'Unknown'
        ) AS attacker_name,
        r.kills
      FROM rivals r
      LEFT JOIN ratings p
        ON p.player_id=r.attacker_discord_id
      ORDER BY r.kills DESC,attacker_name
    `).all(...profileVictimWhere.params,...matchParams));

    const aliasHistory=timedGranularQuery(`${timingPrefix}:aliasHistory`,()=>db.prepare(`
      SELECT
        COALESCE(NULLIF(e.attacker_name,''),'Unknown') AS name,
        COUNT(*) AS kills
      FROM ${attackerTable} e
      WHERE ${identityWhere.sql}
        ${matchFilter}
      GROUP BY name
      ORDER BY kills DESC,name
      LIMIT 25
    `).all(...identityWhere.params,...matchParams));

    const drilldown=timedGranularQuery(`${timingPrefix}:matchDrilldown`,()=>db.prepare(`
      SELECT
        e.id,
        e.match_id,
        e.source_url,
        e.round_num,
        e.event_time_seconds,
        e.event_time_text,
        e.attacker_name,
        e.attacker_team,
        e.attacker_role,
        e.attacker_class,
        e.attacker_class_confidence,
        e.weapon,
        e.victim_name,
        e.victim_key,
        e.victim_steam_id,
        e.victim_discord_id,
        e.victim_team,
        e.is_enemy_kill,
        e.is_team_kill,
        e.is_conced,
        e.is_flag_carrier_kill,
        e.source_confidence,
        m.map_name,
        m.created_at
      FROM ${attackerTable} e
      LEFT JOIN matches m ON m.match_id=e.match_id
      WHERE ${identityWhere.sql}
        ${matchFilter}
      ORDER BY COALESCE(m.created_at,0) DESC,e.match_id DESC,e.round_num,e.event_time_seconds,e.id
      LIMIT ?
    `).all(...identityWhere.params,...matchParams,limit));

    return{
      ...emptyGranularPayload(identity,true),
      sample:samplePayload,
      classWeapons:classWeapons.map(row=>({
        class:row.class,
        weapon:row.weapon,
        kills:Number(row.kills||0),
        matchesWithKill:Number(row.matchesWithKill||0),
        killsPerMatch:Number(row.matchesWithKill||0)>0
          ? Number(row.kills||0)/Number(row.matchesWithKill||0)
          : 0
      })),
      classSummary:classSummary.map(row=>({
        class:row.class,
        matches:Number(row.matches||0),
        wins:Number(row.wins||0),
        losses:Number(row.losses||0),
        ties:Number(row.ties||0)
      })),
      roleClassTime:roleClassTime.map(row=>({
        role:row.role,
        class:row.class,
        seconds:Number(row.seconds||0),
        hours:Number((Number(row.seconds||0)/3600).toFixed(1)),
        flagCaptures:Number(row.flag_captures||0),
        flagTouches:Number(row.flag_touches||0),
        matches:Number(row.matches||0),
        avg_seconds_per_match:Number(row.matches||0)?Math.round(Number(row.seconds||0)/Number(row.matches||0)):0
      })),
      filteredFlags:{
        matches:Number(filteredFlags?.matches||0),
        captures:Number(filteredFlags?.captures||0),
        touches:Number(filteredFlags?.touches||0),
        initialTouches:Number(filteredFlags?.initial_touches||0),
        sentryKills:Number(filteredSentryKills?.sentry_kills||0)
      },
      roleWeapons:roleWeapons.map(row=>({
        role:row.role,
        class:row.class,
        weapon:row.weapon,
        kills:Number(row.kills||0)
      })),
      flagCarrierKills:flagCarrierKills.map(row=>({
        class:row.class,
        weapon:row.weapon,
        kills:Number(row.kills||0),
        matchesWithKill:Number(row.matchesWithKill||0),
        killsPerMatch:Number(row.matchesWithKill||0)>0
          ? Number(row.kills||0)/Number(row.matchesWithKill||0)
          : 0
      })),
      concededKills:concededKills.map(row=>({
        class:row.class,
        weapon:row.weapon,
        kills:Number(row.kills||0),
        matchesWithKill:Number(row.matchesWithKill||0),
        killsPerMatch:Number(row.matchesWithKill||0)>0
          ? Number(row.kills||0)/Number(row.matchesWithKill||0)
          : 0
      })),
      objectiveSummary:objectiveSummary.map(row=>({
        objective:row.objective,
        matches:Number(row.matches||0)
      })),
      objectiveClassSummary:objectiveClassSummary.map(row=>({
        objective:row.objective,
        class:row.class,
        matches:Number(row.matches||0)
      })),
      favoriteVictims:favoriteVictims.map(row=>({
        victimId:row.victim_discord_id||row.victim_steam_id||row.victim_key||null,
        victimSteamId:row.victim_steam_id||null,
        victimKey:row.victim_key||null,
        victimName:row.victim_name,
        kills:Number(row.kills||0)
      })),
      biggestRivals:biggestRivals.map(row=>({
        attackerId:row.attacker_discord_id||row.attacker_steam_id||row.attacker_key||null,
        attackerSteamId:row.attacker_steam_id||null,
        attackerKey:row.attacker_key||null,
        attackerName:row.attacker_name,
        kills:Number(row.kills||0)
      })),
      aliasHistory:aliasHistory.map(row=>({
        name:row.name,
        kills:Number(row.kills||0)
      })),
      matchDrilldown:drilldown.map(mapKillDrilldownRow)
    };
  }),emptyGranularPayload(identity,false));
}

router.get("/player/:id/granular",(req,res)=>{
  if (process.env.API_TIMING_ALL === "1") console.time("GRANULAR TOTAL");
  try{
    const playerId=cleanString(req.params.id,100);
    if(!playerId)return sendError(res,400,"invalid_player");

    const identity=resolvePlayerIdentity(db, playerId);
    const data=buildGranularPlayerPayload(identity,req.query);

    res.setHeader("Cache-Control","public, max-age=5, stale-while-revalidate=20");
    res.json({ok:true,data});
  }catch(error){
    logRouteError("[/api/player/:id/granular]",error);
    sendError(res,500,"player_granular_failed");
  }finally{
    if (process.env.API_TIMING_ALL === "1") console.timeEnd("GRANULAR TOTAL");
  }
});

router.get("/player/:id/granular/events",(req,res)=>{
  try{
    const playerId=cleanString(req.params.id,100);
    if(!playerId)return sendError(res,400,"invalid_player");

    const identity=resolvePlayerIdentity(db, playerId);
    const limit=positiveInt(req.query.limit,100,1,500);
    const offset=positiveInt(req.query.offset,0,0,100000);
    const { identityWhere, matchFilter, matchParams, timingPrefix } = combatFilters(db, cleanString, identity, req.query, true);
    const data=safeTableRead(()=>{
      ensureGranularIndexes();

      const rows=timedGranularQuery(`${timingPrefix}:matchDrilldown`,()=>db.prepare(`
        SELECT
          e.id,
          e.match_id,
          e.source_url,
          e.round_num,
          e.event_time_seconds,
          e.event_time_text,
          e.attacker_name,
          e.attacker_team,
          e.attacker_role,
          e.attacker_class,
          e.attacker_class_confidence,
          e.weapon,
          e.victim_name,
          e.victim_key,
          e.victim_steam_id,
          e.victim_discord_id,
          e.victim_team,
          e.is_enemy_kill,
          e.is_team_kill,
          e.is_conced,
          e.is_flag_carrier_kill,
          e.source_confidence,
          m.map_name,
          m.created_at
        FROM match_kill_events e
        LEFT JOIN matches m ON m.match_id=e.match_id
        WHERE ${identityWhere.sql}
          ${matchFilter}
        ORDER BY COALESCE(m.created_at,0) DESC,e.match_id DESC,e.round_num,e.event_time_seconds,e.id
        LIMIT ? OFFSET ?
      `).all(...identityWhere.params,...matchParams,limit+1,offset));

      const hasMore=rows.length>limit;
      const pageRows=hasMore?rows.slice(0,limit):rows;

      return{
        player:{
          id:identity.id,
          name:identity.name,
          steam_id:identity.steam_id
        },
        total:null,
        hasMore,
        limit,
        offset,
        events:pageRows.map(mapKillDrilldownRow)
      };
    },{
      player:{
        id:identity.id,
        name:identity.name,
        steam_id:identity.steam_id
      },
      total:null,
      hasMore:false,
      limit,
      offset,
      events:[]
    });

    res.setHeader("Cache-Control","public, max-age=5, stale-while-revalidate=20");
    res.json({ok:true,data});
  }catch(error){
    logRouteError("[/api/player/:id/granular/events]",error);
    sendError(res,500,"player_granular_events_failed");
  }
});

// Player Card V3 - Elo + Hampalyzer
router.get("/player/:discordId/v3",(req,res)=>{
  try{
    const discordId=cleanString(req.params.discordId,100);
    if(!discordId)return sendError(res,400,"invalid_player");

    const player=db.prepare(`
      SELECT r.player_id,r.display_name,r.rating,COALESCE(up.hide_elo,0) AS hide_elo
      FROM ratings r
      LEFT JOIN user_prefs up ON up.player_id=r.player_id
      WHERE r.player_id=?
    `).get(discordId);

    if(!player)return sendError(res,404,"player_not_found");

    const steamLinks=db.prepare(`
      SELECT
        psi.*,
        sp.steam_id64,
        sp.personaname,
        sp.profileurl,
        sp.avatar,
        sp.avatarmedium,
        sp.avatarfull
      FROM player_steam_ids psi
      LEFT JOIN steam_profiles sp ON sp.steam_id=psi.steam_id
      WHERE CAST(psi.discord_id AS TEXT)=?
        AND psi.steam_id IS NOT NULL
        AND psi.steam_id!=''
      ORDER BY psi.is_primary DESC, psi.steam_id
    `).all(discordId);

    const steam=steamLinks[0]||null;
    const steamIds = linkedSteamIds(steamLinks);
    const steamId=steam?.steam_id||null;

    const record=db.prepare(`
      SELECT
        COUNT(DISTINCT rc.match_id) AS games,
        MAX(m.created_at) AS last_game_at,
        ${records.profile}
      FROM rating_changes rc
      JOIN matches m ON m.match_id=rc.match_id
      WHERE rc.player_id=? AND m.status='completed' AND m.match_type='pickup'
    `).get(discordId);

    const historyRows=db.prepare(`
      SELECT
        rc.match_id,
        rc.before,
        rc.after,
        rc.delta,
        rc.ts,
        m.map_name,
        UPPER(m.winner) AS winner,
        m.blue_ids,
        m.red_ids
      FROM rating_changes rc
      LEFT JOIN matches m ON m.match_id=rc.match_id
      WHERE rc.player_id=?
        AND m.status='completed' AND m.match_type='pickup'
      ORDER BY rc.ts ASC, rc.match_id ASC
    `).all(discordId);

    let peakElo=Number(player.rating||0);
    let bestStreak=0;
    let currentStreak=0;
    let worstStreak=0;
    let currentLossStreak=0;
    let firstMatchTs=null;
    let lastMatchTs=null;

    const mapRecords = new Map();
    const counted = new Set();
    for(const row of historyRows){
      peakElo=Math.max(peakElo,Number(row.after||row.before||0));

      if(!firstMatchTs)firstMatchTs=Number(row.ts||0);
      lastMatchTs=Number(row.ts||0)||lastMatchTs;

      const team = teamFor(row, discordId, parseIdList);

      const map = row.map_name?.trim();
      if (map && map !== "(unknown)" && !counted.has(row.match_id)) {
        counted.add(row.match_id);
        const key = map.toLowerCase();
        const stats = mapRecords.get(key) || { map, games: 0, wins: 0, losses: 0, ties: 0 };
        stats.games++;
        if (row.winner === "TIE") stats.ties++;
        else if (team && row.winner === team) stats.wins++;
        else if (team && ["BLUE", "RED"].includes(row.winner)) stats.losses++;
        mapRecords.set(key, stats);
      }

      if(team&&row.winner===team){
        currentStreak++;
        bestStreak=Math.max(bestStreak,currentStreak);
        currentLossStreak=0;
      }else if(team&&(row.winner==="BLUE"||row.winner==="RED")){
        currentStreak=0;
        currentLossStreak++;
        worstStreak=Math.max(worstStreak,currentLossStreak);
      }else if(row.winner!=="TIE"){
        currentStreak=0;
        currentLossStreak=0;
      }
    }

    const activeWeeks=firstMatchTs&&lastMatchTs
      ? Math.max(1,(lastMatchTs-firstMatchTs)/604800)
      : 1;
    const eloWindowGames=Math.min(20,historyRows.length);
    const eloWindowStart=eloWindowGames
      ? historyRows[historyRows.length-eloWindowGames]
      : null;
    const eloWindowCurrent=historyRows.length
      ? Number(historyRows[historyRows.length-1]?.after??player.rating??0)
      : Number(player.rating||0);
    const eloWindowBaseline=eloWindowStart
      ? Number(eloWindowStart.before??eloWindowStart.after??eloWindowCurrent)
      : eloWindowCurrent;
    const eloWindowDelta=eloWindowCurrent-eloWindowBaseline;

    const rankRow=player.hide_elo?null:db.prepare(`
      SELECT COUNT(*)+1 AS rank
      FROM ratings r
      LEFT JOIN user_prefs up ON up.player_id=r.player_id
      WHERE COALESCE(up.hide_elo,0)=0
        AND r.rating > ?
    `).get(player.rating||0);

    // The public standings require ten distinct completed games. Stop at ten
    // for each competitor instead of loading everyone's graphs on every profile.
    const standingsRank=player.hide_elo||player.rating==null||record.games<10?null:db.prepare(`
      SELECT COUNT(*)+1 AS rank FROM ratings r
      LEFT JOIN user_prefs up ON up.player_id=r.player_id
      WHERE COALESCE(up.hide_elo,0)=0
        AND (r.rating>? OR (r.rating=? AND r.player_id<?))
        AND (
          SELECT DISTINCT rc.match_id FROM rating_changes rc
          JOIN matches m ON m.match_id=rc.match_id
          WHERE rc.player_id=r.player_id AND m.status='completed' AND m.match_type='pickup'
          LIMIT 1 OFFSET 9
        ) IS NOT NULL
    `).get(player.rating,player.rating,discordId).rank;

    const hStats=steamIds.length?db.prepare(`
      WITH player_rows AS (
        SELECT
          match_id,
          kills,
          deaths,
          enemy_damage,
          team_damage,
          damage_taken,
          flag_captures,
          flag_touches,
          initial_touches,
          flag_time_seconds,
          conc_jumps
        FROM match_player_stats
        WHERE steam_id IN (${placeholders(steamIds)})
        UNION ALL
        SELECT
          match_id,
          kills,
          deaths,
          enemy_damage,
          team_damage,
          damage_taken,
          flag_captures,
          flag_touches,
          initial_touches,
          flag_time_seconds,
          conc_jumps
        FROM match_player_stats
        WHERE player_key IN (${placeholders(steamIds)})
          AND COALESCE(steam_id,'') NOT IN (${placeholders(steamIds)})
      )
      SELECT
        COUNT(DISTINCT match_id) AS matches,
        SUM(kills) AS kills,
        SUM(deaths) AS deaths,
        SUM(enemy_damage) AS damage,
        SUM(team_damage) AS team_damage,
        SUM(damage_taken) AS damage_taken,
        SUM(flag_captures) AS caps,
        SUM(flag_touches) AS touches,
        SUM(initial_touches) AS initial_touches,
        SUM(flag_time_seconds) AS flag_time,
        SUM(conc_jumps) AS conc_jumps
      FROM player_rows
      WHERE match_id IN (SELECT match_id FROM matches WHERE status='completed' AND match_type='pickup')
    `).get(...steamIds,...steamIds,...steamIds):null;

    const classRows=steamIds.length?db.prepare(`
      SELECT class_name,
            SUM(seconds) AS seconds,
            COUNT(DISTINCT match_id) AS matches
      FROM match_player_classes
      WHERE match_id IN (SELECT match_id FROM matches WHERE status='completed' AND match_type='pickup')
        AND player_key IN (${placeholders(steamIds)})
      GROUP BY class_name
      ORDER BY seconds DESC
    `).all(...steamIds):[];

    let mvpGames=0;
    if(steamIds.length){
      try{
        mvpGames = countPlayerMvps(db, steamIds);
      }catch(mvpError){
        if(!String(mvpError?.message||"").includes("no such table")){
          logRouteError("[/api/player/:discordId/v3 mvps]",mvpError);
        }
      }
    }

    const wins=Number(record?.wins||0);
    const losses=Number(record?.losses||0);
    const ties=Number(record?.ties||0);
    const games=wins+losses+ties;
    const decided=wins+losses;
    const lastGameAt=record?.last_game_at==null?null:Number(record.last_game_at);
    const isActive=lastGameAt!=null&&lastGameAt>Math.floor(Date.now()/1000)-30*86400;
    const pugsPerWeek=games?Number((games/activeWeeks).toFixed(1)):0;
    const kills=Number(hStats?.kills||0);
    const deaths=Number(hStats?.deaths||0);
    const hMatches=Number(hStats?.matches||0);
    const totalClassSeconds=classRows.reduce((s,r)=>s+Number(r.seconds||0),0);

    res.setHeader(
      "Cache-Control",
      "public, max-age=1, stale-while-revalidate=2"
    );

    res.json({
      ok:true,
      data:{
        player:{
          id:String(player.player_id),
          name:player.display_name||String(player.player_id),
          steam_id:steamId,
          steam_link:steam||null,
          steam_id64:steam?.steam_id64||null,
          personaname:steam?.personaname||null,
          profileurl:steam?.profileurl||null,
          avatar:steam?.avatar||null,
          avatarmedium:steam?.avatarmedium||null,
          avatarfull:steam?.avatarfull||null
        },
        ratings:{
          elo:player.hide_elo?null:player.rating,
          hidden:!!player.hide_elo,
          rank:player.hide_elo?null:Number(rankRow?.rank||0),
          standings_rank:standingsRank,
          elo_window:{
            games:eloWindowGames,
            delta:player.hide_elo?null:eloWindowDelta
          },
          peak_elo:player.hide_elo?null:peakElo,
          best_streak:bestStreak,
          worst_streak:worstStreak,
          pugs_per_week:pugsPerWeek,
          last_game_at:lastGameAt,
          is_active:isActive,
          wins,
          losses,
          ties,
          games,
          mapRecords: [...mapRecords.values()].sort((a, b) => a.map.localeCompare(b.map)),
          history:player.hide_elo?[]:historyRows.map(row=>({
            elo:row.after,
            delta:row.delta,
            ts:row.ts
          })),
          record:`${wins}-${losses}-${ties}`,
          win_pct:decided?Math.round((wins/decided)*100):0
        },
        hampalyzer:{
          linked:steamIds.length>0,
          matches:hMatches,
          kills,
          deaths,
          kdr:deaths?Number((kills/deaths).toFixed(2)):kills,
          damage:Number(hStats?.damage||0),
          team_damage:Number(hStats?.team_damage||0),
          damage_taken:Number(hStats?.damage_taken||0),
          caps:Number(hStats?.caps||0),
          touches:Number(hStats?.touches||0),
          initial_touches:Number(hStats?.initial_touches||0),
          flag_time:Number(hStats?.flag_time||0),
          conc_jumps:Number(hStats?.conc_jumps||0),
          mvp_games:mvpGames
        },
        classes:classRows.map(r=>{
          const seconds=Number(r.seconds||0);
          return{
            class:r.class_name,
            seconds,
            hours:Number((seconds/3600).toFixed(1)),
            pct:totalClassSeconds?Number(((seconds/totalClassSeconds)*100).toFixed(1)):0,
            matches:Number(r.matches||0),
            avg_seconds_per_match:r.matches?Math.round(seconds/Number(r.matches)):0
          };
        }),
        favorite_class:classRows[0]?.class_name||null
      }
    });
  }catch(e){
    logRouteError("[/api/player/:discordId/v3]",e);
    sendError(res,500,"player_v3_failed");
  }
});

// Recent matches for player
router.get("/player/:id/recent", (req, res) => {
  const pid = cleanString(req.params.id, 100);
  const limit = positiveInt(req.query.limit, 50, 1, MAX_PLAYER_MATCH_LIMIT);
  if (!pid) return sendError(res, 400, "invalid_player");

  try {
    const matches = db.prepare(`
      SELECT DISTINCT ${matchColumns("m")}, m.server_name
      FROM rating_changes rc
      JOIN matches m ON m.match_id = rc.match_id
      WHERE rc.player_id = ?
        AND m.status = 'completed' AND m.match_type='pickup'
      ORDER BY m.created_at DESC
      LIMIT ?
    `).all(pid, limit);

    const hidden = privateRating(pid);
    const adminRows = db.prepare(`
      SELECT match_id, ts, before, after, delta
      FROM rating_changes
      WHERE player_id = ?
        AND (match_id LIKE 'admin-%' OR match_id LIKE 'admin-set-%')
      ORDER BY ts DESC
      LIMIT 5
    `).all(pid);

    const playersByMatch = loadMatchPlayers(matches, { includeRatings: false });
    const steamIds = linkedSteamIds(db.prepare(`
      SELECT steam_id
      FROM player_steam_ids
      WHERE CAST(discord_id AS TEXT) = ?
        AND steam_id IS NOT NULL
        AND steam_id != ''
    `).all(pid));
    let mvpMatchIds = new Set();
    if (steamIds.length) {
      try {
        mvpMatchIds = playerMvpMatches(db, steamIds);
      } catch (mvpError) {
        if (!String(mvpError?.message || "").includes("no such table")) throw mvpError;
      }
    }
    const out = matches.map(row => {
      const serialized = serializeMatch(row, playersByMatch, { includeTfcstats: true });
      const player =
        serialized.blueTeam.find(entry => String(entry.id) === pid) ||
        serialized.redTeam.find(entry => String(entry.id) === pid);
      return {
        ...serialized,
        server_name: row.server_name || null,
        is_mvp: mvpMatchIds.has(String(row.match_id)),
        before: player?.before ?? null,
        after: player?.after ?? null,
        delta: hidden ? null : (player?.delta ?? 0)
      };
    });

    for (const a of adminRows) {
      out.unshift({
        id: a.match_id,
        created_at: a.ts,
        map_name: "(Admin Adjustment)",
        winner: "—",
        status: "admin",
        before: hidden ? null : a.before,
        after: hidden ? null : a.after,
        delta: hidden ? null : a.delta,
        blueTeam: [],
        redTeam: [],
        hampalyzer_url: null,
        score_blue: null,
        score_red: null
      });
    }

    out.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
    const servers = db.prepare(`
      SELECT DISTINCT m.server_name
      FROM rating_changes rc
      JOIN matches m ON m.match_id = rc.match_id
      WHERE rc.player_id = ? AND m.status = 'completed' AND m.match_type='pickup'
        AND m.server_name IS NOT NULL AND TRIM(m.server_name) != ''
      ORDER BY m.server_name COLLATE NOCASE
    `).all(pid).map(row => row.server_name);
    res.json({ ok: true, data: out.slice(0, limit), servers });
  } catch (err) {
    logRouteError("[recent]", err);
    sendError(res, 500, "player_recent_failed");
  }
});

// Player per-map stats
router.get("/player/:id/permap", (req, res) => {
  try {
    const pid = cleanString(req.params.id, 100);
    if (!pid) return sendError(res, 400, "invalid_player");

    const rows = db.prepare(`
      SELECT r.match_id, r.before, r.after, r.delta,
             m.map_name, CASE WHEN m.status='completed' THEN UPPER(m.winner) ELSE m.winner END AS winner, m.status, m.blue_ids, m.red_ids
      FROM rating_changes r
      LEFT JOIN matches m ON m.match_id = r.match_id
      WHERE r.player_id = ?
        AND m.status IN ('in_progress','completed')
        AND m.map_name IS NOT NULL AND m.map_name != '(unknown)'
    `).all(pid);

    const hidden = privateRating(pid);
    const box = new Map();
    for (const r of rows) {
      const key = r.map_name || "(unknown)";
      const b = box.get(key) || { map: key, gp: 0, w: 0, l: 0, t: 0, sumDelta: 0 };

      const team = teamFor(r, pid, parseIdList);

      if (r.winner) {
        if (r.winner === "TIE") b.t += 1;
        else if (team && r.winner === team) b.w += 1;
        else if (team && r.winner !== team && r.winner !== "In Progress") b.l += 1;
      }

      b.gp += 1;
      b.sumDelta += Number(r.delta) || 0;
      box.set(key, b);
    }

    const out = Array.from(box.values()).map(b => {
      const avgDelta = b.gp ? Math.round(b.sumDelta / b.gp) : 0;
      const decided = b.w + b.l;
      const winPct   = decided ? Math.round((b.w / decided) * 100) : 0;
      return { map: b.map, gp: b.gp, w: b.w, l: b.l, t: b.t, win_pct: winPct, avg_delta: hidden ? null : avgDelta };
    });

    out.sort((a,b) => b.gp - a.gp || b.win_pct - a.win_pct || a.map.localeCompare(b.map));
    res.json({ ok: true, data: out, count: out.length });
  } catch (e) {
    logRouteError("[player permap]", e);
    sendError(res, 500, "player_permap_failed");
  }
});

// Top players
// ✅ FIXED: removed N+1 query — rating now comes from the main JOIN instead of a per-row lookup
// ✅ CACHED: results reused for 30s
router.get("/topplayers", (req, res) => {
  try {
    const days = positiveInt(req.query.days, 30, 1, 3650);
    const cutoff = Math.floor(Date.now() / 1000) - (days * 86400);
    const cacheKey = `topplayers_${days}`;

    const out = cached(cacheKey, () => topPlayers(db, cutoff));

    res.json({ ok: true, data: out });
  } catch (e) {
    logRouteError("[/api/topplayers]", e);
    sendError(res, 500, "topplayers_failed");
  }
});


  return router;
}

function topPlayers(db, cutoff) {
  const rows = db.prepare(`
    WITH top_delta AS (
      SELECT r.player_id,
             COUNT(*) AS games,
             SUM(r.delta) AS delta
      FROM rating_changes r
      JOIN matches m ON m.match_id = r.match_id
      LEFT JOIN user_prefs prefs ON prefs.player_id = r.player_id
      WHERE m.status='completed' AND m.match_type='pickup' AND m.created_at >= ? AND COALESCE(prefs.hide_elo,0)=0
      GROUP BY r.player_id
      HAVING games > 0
      ORDER BY delta DESC
      LIMIT 20
    )
    SELECT td.player_id,
           MAX(rt.display_name) as display_name,
           MAX(rt.rating)       as current_rating,
           up.hide_elo,
           td.games as games,
           ${records.player},
           td.delta as delta
    FROM top_delta td
    JOIN rating_changes r ON r.player_id = td.player_id
    JOIN matches m ON m.match_id = r.match_id
    LEFT JOIN ratings rt ON rt.player_id = td.player_id
    LEFT JOIN user_prefs up ON up.player_id = td.player_id
    WHERE m.status='completed' AND m.match_type='pickup' AND m.created_at >= ?
    GROUP BY td.player_id
    ORDER BY td.delta DESC
    LIMIT 20
  `).all(cutoff, cutoff);

  // ✅ current_rating comes from the JOIN above — no extra query per row
  return rows.map((r, i) => ({
    rank: i + 1,
    id: String(r.player_id),
    player: r.display_name || String(r.player_id),
    record: `${r.wins}-${r.losses}-${r.ties}`,
    delta: r.hide_elo ? null : (r.delta || 0),
    current: r.hide_elo ? null : (r.current_rating ?? null),
    hidden: !!r.hide_elo
  }));
}

module.exports = { createPlayersRouter, topPlayers };
