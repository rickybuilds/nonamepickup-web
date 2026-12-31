"use strict";

const { parentPort, workerData } = require("node:worker_threads");
const Database = require("better-sqlite3");
const { buildNnMvp, NEW_FORMULA_VERSION } = require("../lib/nnMvp");
const { rankOffense } = require("../lib/offenseRoundRatings");
const { roundStars } = require("../lib/roundStars");

function compare(db, map) {
  // Round IDs are local indices. Send only the badge state, never the profile ID.
  const supporters = new Set();
  try {
    const ids = JSON.parse(require("node:fs").readFileSync(require("../config").SUPPORTERS_FILE, "utf8"));
    if (Array.isArray(ids)) ids.forEach(id => supporters.add(String(id)));
  } catch { /* Supporter badges are optional. */ }
  const rows = db.prepare(`
    WITH links AS (
      SELECT steam_id, max(discord_id) AS discord_id FROM player_steam_ids
      WHERE steam_id IS NOT NULL AND steam_id != '' GROUP BY steam_id
    ), times AS (
      SELECT c.match_id,c.round_num,c.player_key,lower(trim(c.class_name)) AS class,
             sum(c.seconds) AS seconds
      FROM matches m JOIN match_player_classes c USING(match_id)
      WHERE m.status='completed' AND m.map_name=?
        AND c.seconds>0 AND lower(trim(c.class_name)) NOT IN ('','unknown','spectator','unassigned')
      GROUP BY c.match_id,c.round_num,c.player_key,lower(trim(c.class_name))
    ), participation AS (
      SELECT *,sum(seconds) OVER appearance AS total,
             json_group_object(class,seconds) OVER appearance AS class_seconds,
             row_number() OVER (appearance ORDER BY seconds DESC,class ASC) AS priority
      FROM times WINDOW appearance AS (PARTITION BY match_id,round_num,player_key)
    ), carriers AS (
      SELECT e.match_id,e.round_num,e.attacker_key,count(*) AS flag_carrier_kills
      FROM matches m JOIN match_kill_events e USING(match_id)
      WHERE m.status='completed' AND m.map_name=? AND e.is_enemy_kill=1 AND e.is_flag_carrier_kill=1
      GROUP BY e.match_id,e.round_num,e.attacker_key
    )
    SELECT r.*,m.created_at,p.class,p.class_seconds,k.flag_carrier_kills,
           CAST(coalesce(pk.discord_id,sid.discord_id) AS TEXT) AS profile_id,
           coalesce(pk.discord_id,sid.discord_id,nullif(r.player_key,''),r.steam_id) AS account,
           coalesce(nullif(a.display_name,''),r.display_name) AS player_name,
           CASE r.team_name WHEN rr.offense_team THEN 'Offense' WHEN rr.defense_team THEN 'Defense' END AS side
    FROM participation p
    JOIN match_player_round_stats r USING(match_id,round_num,player_key)
    JOIN match_rounds rr USING(match_id,round_num)
    JOIN matches m USING(match_id)
    LEFT JOIN links pk ON pk.steam_id=r.player_key
    LEFT JOIN links sid ON sid.steam_id=r.steam_id
    LEFT JOIN ratings a ON a.player_id=coalesce(pk.discord_id,sid.discord_id)
    LEFT JOIN carriers k ON k.match_id=r.match_id AND k.round_num=r.round_num AND k.attacker_key=r.player_key
    WHERE rr.offense_team<>rr.defense_team AND rr.duration_seconds>0
      AND p.total BETWEEN rr.duration_seconds*0.7 AND rr.duration_seconds+2
      AND p.priority=1
    ORDER BY m.created_at DESC,r.round_num DESC,r.player_key
  `).all(map, map);

  const groups = new Map();
  const profiles = new Map();
  for (const row of rows) {
    if (!row.side) continue;
    row.rating = roundStars(row, row.side, row.class, row.flag_carrier_kills);
    // A player's round can have stars even without enough historical peers to rank.
    if (row.profile_id) {
      if (!profiles.has(row.profile_id)) profiles.set(row.profile_id, []);
      profiles.get(row.profile_id).push({
        match: String(row.match_id), round: row.round_num, side: row.side,
        class: row.class, rating: row.rating
      });
    }
    const key = row.side + "/" + row.class;
    if (!groups.has(key)) groups.set(key, []);
    const group = groups.get(key);
    // NN aggregates by player key. Give every appearance its own identity.
    group.push({
      ...row, identity: row.account || row.display_name, player_key: String(group.length),
      deaths: (+row.deaths_by_enemy || 0) + (+row.deaths_by_team || 0) + (+row.suicides || 0),
      damage_taken: (+row.damage_taken_enemy || 0) + (+row.damage_taken_team || 0)
    });
  }

  const result = [];
  const identities = new Map();
  for (const group of groups.values()) {
    const scores = buildNnMvp({ playerStats: group, roundPlayerStats: group,
      flagCarrierKills: group, formulaVersion: NEW_FORMULA_VERSION });
    if (!scores.available) continue;
    const rounds = scores.players.map(player => {
      const row = group[Number(player.player_key)];
      if (!identities.has(row.identity)) identities.set(row.identity, identities.size);
      const split = Object.entries(JSON.parse(row.class_seconds))
        .sort(([a, x], [b, y]) => y - x || (a < b ? -1 : a > b ? 1 : 0));
      const round = { id: identities.get(row.identity), name: row.player_name || "Unknown",
        supporter: supporters.has(row.profile_id) || undefined,
        classTimes: split.length > 1 ? split : undefined,
        match: String(row.match_id), round: row.round_num, date: row.created_at,
        rank: player.rank, nn: player.final_score, rating: row.rating, ...player.raw };
      return round;
    });
    result.push({ side: group[0].side, class: group[0].class, rounds });
  }

  // Collect all map baselines before scoring mixed-class appearances.
  rankOffense(result);
  for (const group of result) {
    const { rounds } = group;
    // Percent of other rounds beaten, with half credit for ties.
    for (let i = 0; i < rounds.length;) {
      let end = i + 1;
      while (end < rounds.length && rounds[end].nn === rounds[i].nn) end++;
      const percentile = 100 * (rounds.length - end + (end - i - 1) / 2) / (rounds.length - 1);
      for (let j = i; j < end; j++) {
        rounds[j].percentile = Number(percentile.toFixed(2));
      }
      i = end;
    }
  }
  for (const [id, records] of profiles) profiles.set(id, JSON.stringify(records));
  return { body: JSON.stringify(result), profiles };
}

module.exports = { compare };
if (parentPort && require.main === module) {
  require("../lib/background").lowPriority();
  const db = new Database(workerData.path, { readonly: true, fileMustExist: true, timeout: 1000 });
  try {
    parentPort.postMessage(compare(db, workerData.map));
  } finally {
    db.close();
  }
}
