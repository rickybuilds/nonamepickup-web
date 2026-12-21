"use strict";

const margin = "ABS(m.score_blue - m.score_red)";
const total = "(m.score_blue + m.score_red)";
const results = new Map([
  ["Blue wins", "UPPER(m.winner)='BLUE'"],
  ["Red wins", "UPPER(m.winner)='RED'"],
  ["Ties", "UPPER(m.winner)='TIE'"],
  ["Margin under 25", margin + "<25"],
  ["Margin up to 25", margin + "<=25"],
  ["Margin over 25", margin + ">25"],
]);
const states = new Map([
  ["Live", "in_progress"],
  ["Pending", "pending"],
  ["Playtest", "playtest"],
]);

// Only fixed SQL fragments enter the statement. Page before loading player detail.
function archiveQuery(query, base) {
  const args = [];
  let where = base;
  const map = String(query.map || "")
    .trim()
    .slice(0, 200);
  const q = String(query.q || "")
    .trim()
    .slice(0, 120);
  if (map) {
    where += " AND m.map_name=?";
    args.push(map);
  }
  if (results.has(query.result)) {
    where += " AND m.status='completed' AND " + results.get(query.result);
  } else if (states.has(query.result)) {
    where += " AND m.status=?";
    args.push(states.get(query.result));
  }
  if (q) {
    where += ` AND (instr(lower(m.match_id),lower(?)) OR instr(lower(m.map_name),lower(?))
      OR EXISTS (
        SELECT 1 FROM (
          SELECT value AS id FROM json_each(CASE WHEN json_valid(m.blue_ids) THEN m.blue_ids ELSE '[]' END)
          UNION ALL
          SELECT value AS id FROM json_each(CASE WHEN json_valid(m.red_ids) THEN m.red_ids ELSE '[]' END)
        ) roster
        WHERE instr(lower(roster.id),lower(?)) OR CAST(roster.id AS TEXT) IN (
          SELECT CAST(player_id AS TEXT) FROM ratings WHERE instr(lower(display_name), lower(?))
        )
      ))`;
    args.push(q, q, q, q);
  }
  let order = "m.created_at DESC, m.match_id DESC";
  if (query.sort === "Oldest first") order = "m.created_at ASC, m.match_id ASC";
  if (query.sort === "Highest total" || query.sort === "Lowest total") {
    const direction = query.sort === "Highest total" ? "DESC" : "ASC";
    order = `${total} IS NULL, ${total} ${direction}, ${order}`;
  }
  return { where, order, args };
}
module.exports = { archiveQuery };
