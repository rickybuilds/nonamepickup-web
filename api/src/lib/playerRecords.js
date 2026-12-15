"use strict";

const { parseIdList } = require("../helpers/values");

function teamFor(row, playerId, parse = parseIdList) {
  const id = String(playerId);
  if (parse(row.blue_ids).includes(id)) return "BLUE";
  if (parse(row.red_ids).includes(id)) return "RED";
  return null;
}

// Only build fragments here from fixed column names. Granular queries bind
// the same ID four times, once for each winner/roster combination.
function recordColumns(id, winner = "m.winner") {
  const onTeam = (team) => `EXISTS (
    SELECT 1 FROM json_each(m.${team}_ids)
    WHERE CAST(value AS TEXT) = CAST(${id} AS TEXT)
  )`;
  const total = (blue, red) => `SUM(CASE
    WHEN ${winner}='BLUE' AND ${onTeam(blue)} THEN 1
    WHEN ${winner}='RED' AND ${onTeam(red)} THEN 1
    ELSE 0 END)`;
  return `${total("blue", "red")} AS wins,
          ${total("red", "blue")} AS losses,
          SUM(CASE WHEN ${winner}='TIE' THEN 1 ELSE 0 END) AS ties`;
}

const records = {
  standings: recordColumns("rt.player_id"),
  player: recordColumns("r.player_id"),
  sample: recordColumns("?"),
  profile: recordColumns("rc.player_id", "UPPER(m.winner)"),
};

const primarySteam = `primary_steam AS (
  SELECT discord_id, MIN(steam_id) AS steam_id
  FROM player_steam_ids
  WHERE is_primary = 1
  GROUP BY discord_id
)`;

module.exports = { records, primarySteam, teamFor };
