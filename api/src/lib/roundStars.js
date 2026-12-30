"use strict";

// NN round stars v1. Empirical estimates for standard 4v4 halves, independent
// of the ladder, other matches and the historical comparison population.
function roundStars(row, side, primary, carriers) {
  const kills = Number(row.kills || 0);
  const damage = Number(row.enemy_damage || 0);
  const friendly = Number(row.team_damage || 0);
  let score;
  if (side === "Offense") {
    score = 0.70 + 0.034 * kills + 0.00030 * damage - 0.00032 * friendly
      + 0.145 * (row.sentry_kills || 0) + 0.142 * (row.flag_touches || 0)
      + 0.32 * (row.initial_touches || 0) + 0.03 * (row.flag_captures || 0)
      + 0.0017 * (row.flag_time_seconds || 0);
  } else if (side === "Defense") {
    const killWeight = primary === "hwguy" ? 0.020 : primary === "engineer" ? 0.079 : 0.063;
    score = 0.57 + killWeight * kills + 0.00038 * damage - 0.00013 * friendly
      + 0.059 * (carriers || 0);
  } else return null;
  return Math.max(0, Math.min(10, score)).toFixed(1);
}

// Use the same participation cutoff and primary class as the map report.
function matchStars(db, matchId, rounds, players) {
  const stars = new Map();
  if (!rounds.length || !players.length) return stars;
  const classes = db.prepare(`SELECT round_num,player_key,lower(trim(class_name)) AS class,
      sum(seconds) AS played
    FROM match_player_classes WHERE match_id=? AND seconds>0
      AND lower(trim(class_name)) NOT IN ('','unknown','spectator','unassigned')
    GROUP BY round_num,player_key,lower(trim(class_name)) ORDER BY played DESC,class`).all(matchId);
  const kills = db.prepare(`SELECT round_num,attacker_key,count(*) AS carriers
    FROM main.match_kill_events WHERE match_id=? AND is_enemy_kill=1 AND is_flag_carrier_kill=1
    GROUP BY round_num,attacker_key`).all(matchId);
  for (const row of players) {
    const round = rounds.find(r => r.round_num === row.round_num);
    if (!round || !round.offense_team || !round.defense_team ||
        round.offense_team === round.defense_team || !(round.duration_seconds > 0)) continue;
    const side = row.team_name === round.offense_team ? "Offense"
      : row.team_name === round.defense_team ? "Defense" : null;
    const times = classes.filter(c => c.round_num === row.round_num && c.player_key === row.player_key);
    const played = times.reduce((sum, c) => sum + c.played, 0);
    if (played < round.duration_seconds * 0.7 || played > round.duration_seconds + 2) continue;
    const carrier = kills.find(k => k.round_num === row.round_num && k.attacker_key === row.player_key);
    stars.set(row, roundStars(row, side, times[0].class, carrier?.carriers));
  }
  return stars;
}

// Bound every stats lookup to the requested matches. A history page must
// never need to build a map leaderboard or acquire the background lock.
function historyStars(db, player, matches) {
  const rows = db.prepare(`WITH linked AS (
      SELECT steam_id,max(discord_id) AS id FROM player_steam_ids
      WHERE steam_id IS NOT NULL AND steam_id<>'' GROUP BY steam_id
    ), appearances AS (
      SELECT r.*,rr.duration_seconds,
        CASE r.team_name WHEN rr.offense_team THEN 'Offense'
          WHEN rr.defense_team THEN 'Defense' END AS side
      FROM match_player_round_stats r
      JOIN matches m USING(match_id)
      JOIN match_rounds rr USING(match_id,round_num)
      LEFT JOIN linked pk ON pk.steam_id=r.player_key
      LEFT JOIN linked sid ON sid.steam_id=r.steam_id
      WHERE r.match_id IN (SELECT value FROM json_each(?)) AND m.status='completed'
        AND rr.offense_team<>rr.defense_team AND rr.duration_seconds>0
        AND CAST(coalesce(pk.id,sid.id) AS TEXT)=?
    )
    SELECT a.*,lower(trim(c.class_name)) AS class,sum(c.seconds) AS played
    FROM appearances a JOIN match_player_classes c USING(match_id,round_num,player_key)
    WHERE a.side IS NOT NULL AND c.seconds>0
      AND lower(trim(c.class_name)) NOT IN ('','unknown','spectator','unassigned')
    GROUP BY a.match_id,a.round_num,a.player_key,lower(trim(c.class_name))
    ORDER BY a.round_num,played DESC,class`).all(JSON.stringify(matches), player);
  const carriers = db.prepare(`SELECT count(*) FROM main.match_kill_events
    WHERE match_id=? AND round_num=? AND attacker_key=?
      AND is_enemy_kill=1 AND is_flag_carrier_kill=1`).pluck();
  const groups = new Map();
  for (const row of rows) {
    const key = JSON.stringify([row.match_id, row.round_num, row.player_key]);
    if (!groups.has(key)) groups.set(key, row);
    else groups.get(key).played += row.played;
  }
  const result = [];
  for (const row of groups.values()) {
    if (row.played < row.duration_seconds * 0.7 || row.played > row.duration_seconds + 2) continue;
    const stops = row.side === "Defense" ? carriers.get(row.match_id, row.round_num, row.player_key) : 0;
    result.push({ match: String(row.match_id), round: row.round_num, side: row.side,
      class: row.class, rating: roundStars(row, row.side, row.class, stops) });
  }
  return result;
}

module.exports = { roundStars, matchStars, historyStars };
