"use strict";

function createStatements(db, matchColumns) {
  const analyticsInsertStmt = db.prepare(`
  INSERT INTO web_analytics
  (ts, ip, method, path, user_agent)
  VALUES (?, ?, ?, ?, ?)
`);

  const statsSummaryStmt = db.prepare(`
  SELECT
    COUNT(*) AS totalMatches,
    SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS matches1d,
    SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS matches7d,
    SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS matches30d
  FROM matches
  WHERE status='completed' AND match_type='pickup'
`);

  return { analyticsInsertStmt, statsSummaryStmt, ...createCompareStatements(db, matchColumns) };
}

function createCompareStatements(db, matchColumns) {
  const compareProfileStmt = db.prepare(`
  SELECT r.player_id, r.display_name, r.rating, COALESCE(u.hide_elo,0) AS hide_elo
  FROM ratings r
  LEFT JOIN user_prefs u ON u.player_id = r.player_id
  WHERE r.player_id = ?
`);

  const compareMatchesStmt = db.prepare(`
  SELECT ${matchColumns("m")}
  FROM matches m
  WHERE m.match_id IN (
    SELECT match_id FROM rating_changes WHERE player_id = ?
    INTERSECT
    SELECT match_id FROM rating_changes WHERE player_id = ?
  ) AND m.status = 'completed' AND m.match_type = 'pickup'
  ORDER BY m.created_at DESC, m.match_id DESC
`);

  return {
    compareProfileStmt,
    compareMatchesStmt
  };
}

module.exports = { createStatements, createCompareStatements };
