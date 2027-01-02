"use strict";

// Scoreboards only report whole-round totals. Never credit a switch to either class.
function singleClassRounds(playerOnly = false) {
  return `
    SELECT match_id, round_num, player_key, MIN(LOWER(TRIM(class_name))) AS only_class
    FROM match_player_classes
    WHERE seconds > 0 AND LOWER(TRIM(class_name)) NOT IN ('spectator', 'unassigned')
      ${playerOnly ? "AND player_key IN (SELECT player_key FROM appearances)" : ""}
    GROUP BY match_id, round_num, player_key
    HAVING COUNT(DISTINCT LOWER(TRIM(class_name))) = 1
  `;
}

module.exports = { singleClassRounds };
