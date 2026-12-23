"use strict";

function safeTableRead(fn, fallback) {
  try {
    return fn();
  } catch (error) {
    if (String(error?.message || "").includes("no such table")) return fallback;
    throw error;
  }
}

function placeholders(values) {
  return values.map(() => "?").join(",");
}

const OFFICIAL_KILL_CLASS_CONFIDENCES = [
  "exact_event",
  "exact_single_class_round",
  "exact_timeline_match",
  "exact_after_pause_clamped",
];

function resolvePlayerIdentity(db, playerId) {
  const player = db
    .prepare(
      `
    SELECT player_id,display_name
    FROM ratings
    WHERE player_id=?
  `,
    )
    .get(playerId);

  const steamRows = safeTableRead(
    () =>
      db
        .prepare(
          `
    SELECT steam_id
    FROM player_steam_ids
    WHERE discord_id=?
      AND steam_id IS NOT NULL
      AND steam_id!=''
    ORDER BY is_primary DESC, steam_id
  `,
        )
        .all(playerId),
    [],
  );

  const directSteam = String(playerId || "").startsWith("STEAM_") ? [String(playerId)] : [];
  const steamIds = linkedSteamIds(steamRows, directSteam);

  return {
    id: String(player?.player_id || playerId),
    name: player?.display_name || String(playerId),
    steam_id: steamIds[0] || null,
    steamIds,
    requestedId: String(playerId || ""),
  };
}

function officialKillConfidenceWhere(alias = "") {
  const prefix = alias ? alias + "." : "";
  return `${prefix}attacker_class_confidence IN (${placeholders(OFFICIAL_KILL_CLASS_CONFIDENCES)})`;
}

function linkedSteamIds(rows, direct = []) {
  return [...new Set([...rows.map((row) => String(row.steam_id || "")).filter(Boolean), ...direct])];
}

function mvpSource(steamIds) {
  const slots = placeholders(steamIds);
  return `FROM canonical_match_mvps WHERE (mvp_player_key IN (${slots}) OR steam_id IN (${slots}))
    AND match_id IN (SELECT match_id FROM matches WHERE status='completed' AND match_type='pickup')`;
}

function countPlayerMvps(db, steamIds) {
  if (!steamIds.length) return 0;
  const row = db
    .prepare(`SELECT COUNT(DISTINCT match_id) AS mvp_games ${mvpSource(steamIds)}`)
    .get(...steamIds, ...steamIds);
  return Number(row?.mvp_games || 0);
}

function playerMvpMatches(db, steamIds) {
  if (!steamIds.length) return new Set();
  const rows = db
    .prepare(`SELECT DISTINCT match_id ${mvpSource(steamIds)}`)
    .all(...steamIds, ...steamIds);
  return new Set(rows.map((row) => String(row.match_id)));
}

// Only use linked Steam IDs for events missing a Discord ID. A direct
// Steam lookup intentionally selects just that account.
function eventWhere(identity, role) {
  const steam = `e.${role}_steam_id`;
  const discord = `e.${role}_discord_id`;
  const requested = String(identity.requestedId || identity.id || "");
  if (requested.startsWith("STEAM_")) {
    const params = identity.steamIds.length ? identity.steamIds : [requested];
    return { sql: `${steam} IN (${placeholders(params)})`, params };
  }
  if (!identity.steamIds.length) return { sql: `${discord}=?`, params: [identity.id] };
  return {
    sql: `(${discord}=? OR ((${discord} IS NULL OR ${discord}='')
      AND ${steam} IN (${placeholders(identity.steamIds)})))`,
    params: [identity.id, ...identity.steamIds],
  };
}

function combatFilters(db, cleanString, identity, options, events = false) {
  const matchId = options.matchId ? cleanString(options.matchId, 100) : "";
  const mapName = options.map ? cleanString(options.map, 200) : "";
  const serverName = options.server ? cleanString(options.server, 200) : "";
  const classFilter = options.class ? cleanString(options.class, 50).toLowerCase() : "";
  const weaponFilter = options.weapon ? cleanString(options.weapon, 100) : "";
  const objectiveFilter = options.objective ? cleanString(options.objective, 40).toLowerCase() : "";
  const victimFilter = options.victim ? cleanString(options.victim, 120) : "";
  const rivalFilter = options.rival ? cleanString(options.rival, 120) : "";
  const officialOnly = events ? options.official === "1" : String(options.official || "") === "1";
  const eventIdentity = rivalFilter ? resolvePlayerIdentity(db, rivalFilter) : identity;
  const identityWhere = eventWhere(eventIdentity, "attacker");
  const profileVictimWhere = eventWhere(identity, "victim");
  const officialWhere = officialKillConfidenceWhere("e");
  function matchScope(alias) {
    // Prefer the attacker and victim indexes for event reads.
    const filters = [`AND ${alias === "e" ? "+" : ""}${alias}.match_id IN (SELECT match_id FROM matches WHERE status='completed' AND match_type='pickup')`],
      params = [];
    if (serverName) {
      filters.push(`AND ${alias}.match_id IN (SELECT match_id FROM matches WHERE server_name=?)`);
      params.push(serverName);
    }
    if (matchId) {
      filters.push(`AND ${alias}.match_id=?`);
      params.push(matchId);
    }
    if (mapName) {
      filters.push(`AND ${alias}.match_id IN (SELECT match_id FROM matches WHERE map_name=?)`);
      params.push(mapName);
    }
    return { filters, params };
  }
  const { filters: matchFilters, params: matchParams } = matchScope("e");
  if (classFilter) {
    matchFilters.push("AND LOWER(COALESCE(NULLIF(e.attacker_class,''),'unknown'))=?");
    matchParams.push(classFilter);
  }
  if (weaponFilter) {
    matchFilters.push("AND e.weapon=?");
    matchParams.push(weaponFilter);
  }
  if (objectiveFilter === "flag") {
    matchFilters.push("AND e.is_enemy_kill=1 AND COALESCE(e.is_flag_carrier_kill,0)=1");
  } else if (objectiveFilter === "conced") {
    matchFilters.push("AND e.is_enemy_kill=1 AND COALESCE(e.is_conced,0)=1");
  }
  if (victimFilter) {
    matchFilters.push(`AND (
      e.victim_discord_id=?
      OR e.victim_steam_id=?
      OR e.victim_key=?
      OR e.victim_name=?
    )`);
    matchParams.push(victimFilter, victimFilter, victimFilter, victimFilter);
  }
  if (rivalFilter) {
    matchFilters.push(`AND ${profileVictimWhere.sql}`);
    matchParams.push(...profileVictimWhere.params);
  }
  if (officialOnly) {
    matchFilters.push(`AND ${officialWhere}`);
    matchParams.push(...OFFICIAL_KILL_CLASS_CONFIDENCES);
  }
  const matchFilter = matchFilters.join("\n        ");
  const timingPrefix = `granular:${identity.id}${events ? ":events" : ""}${serverName ? ":server:" + serverName : ""}${mapName ? ":map:" + mapName : ""}${matchId ? ":" + matchId : ""}${classFilter ? ":class:" + classFilter : ""}${weaponFilter ? ":weapon:" + weaponFilter : ""}${objectiveFilter ? ":objective:" + objectiveFilter : ""}${victimFilter ? ":victim" : ""}${rivalFilter ? ":rival:" + rivalFilter : ""}`;

  // These aliases and the snapshot table name come from the query builder.
  // Apply event filters to class and flag totals through the same match IDs.
  function totalsScope(alias, attackerTable) {
    const { filters, params } = matchScope(alias);
    if (alias === "c" && classFilter) {
      filters.push("AND LOWER(c.class_name)=?");
      params.push(classFilter);
    }
    if (classFilter || weaponFilter || objectiveFilter || victimFilter || rivalFilter || officialOnly) {
      filters.push(`AND ${alias}.match_id IN (
        SELECT DISTINCT e.match_id FROM ${attackerTable} e
        WHERE ${identityWhere.sql} ${matchFilter}
      )`);
      params.push(...identityWhere.params, ...matchParams);
    }
    return { sql: filters.join("\n        "), params };
  }
  return {
    rivalFilter,
    eventIdentity,
    identityWhere,
    profileVictimWhere,
    officialWhere,
    matchFilter,
    matchParams,
    timingPrefix,
    totalsScope,
  };
}

module.exports = {
  linkedSteamIds,
  countPlayerMvps,
  playerMvpMatches,
  safeTableRead,
  placeholders,
  resolvePlayerIdentity,
  OFFICIAL_KILL_CLASS_CONFIDENCES,
  combatFilters,
};
