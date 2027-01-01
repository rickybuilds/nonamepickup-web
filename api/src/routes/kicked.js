"use strict";

const express = require("express");

function splitNames(value, cleanString) {
  const values = Array.isArray(value)
    ? value
    : String(value || "").split(",");

  return values
    .map(name => cleanString(name, 200))
    .filter(Boolean);
}

function parseTimestamp(value) {
  const parsed = Date.parse(String(value || ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function buildKickedPayload(rows, cleanString, playerNames = new Map()) {
  const events = [];
  const offenders = new Map();

  for (const [sourceIndex, row] of (Array.isArray(rows) ? rows : []).entries()) {
    if (!row || typeof row !== "object") continue;

    const ids = (Array.isArray(row.ids) ? row.ids : [])
      .map(id => cleanString(id, 100))
      .filter(Boolean);
    const names = splitNames(row.names ?? row.name, cleanString);
    const playerCount = Math.max(ids.length, names.length);
    const eventPlayers = [];
    const eventIds = new Set();

    for (let index = 0; index < playerCount; index += 1) {
      const id = ids[index] || `name:${String(names[index] || "unknown").toLowerCase()}`;
      const name = cleanString(playerNames.get(id), 200) || names[index] || ids[index] || "Unknown";
      if (eventIds.has(id)) continue;
      eventIds.add(id);

      const player = { id, name };
      eventPlayers.push(player);

      const existing = offenders.get(id) || {
        id,
        name,
        kicks: 0,
        last_kicked_at: null,
        last_kicked_at_ms: null
      };
      const eventTime = parseTimestamp(row.timestamp);
      existing.name = name || existing.name;
      existing.kicks += 1;
      if (
        eventTime != null &&
        (existing.last_kicked_at_ms == null || eventTime >= existing.last_kicked_at_ms)
      ) {
        existing.last_kicked_at = cleanString(row.timestamp, 100);
        existing.last_kicked_at_ms = eventTime;
      }
      offenders.set(id, existing);
    }

    if (!eventPlayers.length) continue;

    events.push({
      id: sourceIndex + 1,
      timestamp: cleanString(row.timestamp, 100),
      timestamp_ms: parseTimestamp(row.timestamp),
      reason: cleanString(row.reason, 100) || "unknown",
      players: eventPlayers
    });
  }

  events.sort((a, b) => (b.timestamp_ms || 0) - (a.timestamp_ms || 0) || b.id - a.id);

  const leaderboard = [...offenders.values()]
    .sort((a, b) =>
      b.kicks - a.kicks ||
      (b.last_kicked_at_ms || 0) - (a.last_kicked_at_ms || 0) ||
      a.name.localeCompare(b.name)
    )
    .map((player, index) => ({
      rank: index + 1,
      id: player.id,
      name: player.name,
      kicks: player.kicks,
      last_kicked_at: player.last_kicked_at
    }));

  return {
    ok: true,
    generated_at: Date.now(),
    summary: {
      kick_events: events.length,
      missed_votes: events.reduce((total, event) => total + event.players.length, 0),
      unique_players: leaderboard.length
    },
    leaderboard,
    events
  };
}

function buildJailPayload(rows, cleanString, names) {
  const leaderboard = rows.filter(row => row && ["all", "2026"].includes(row.period) &&
    /^\d{1,20}$/.test(row.id) && Number.isSafeInteger(row.seconds) && row.seconds > 0 &&
    Number.isSafeInteger(row.stays) && row.stays > 0 && Number.isSafeInteger(row.longest) &&
    row.longest > 0 && row.longest <= row.seconds)
    .map(({ period, id, seconds, stays, longest }) => ({
      period, id, seconds, stays, longest,
      name: cleanString(names.get(id), 200) || "Player #" + id.slice(-4)
    }))
    .sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name));
  return { ok: true, leaderboard };
}

function buildStealsPayload(rows, cleanString, names) {
  const players = new Map();
  const history = [];
  function player(id, person, time) {
    if (!players.has(id)) players.set(id, { steals: 0, lost: 0, latest: -Infinity });
    const entry = players.get(id);
    for (const value of [person.name, names.get(id)]) {
      const name = cleanString(value, 200);
      if (time >= entry.latest && name && name !== id && !/\d{16,}/.test(name)) {
        entry.name = name;
        entry.latest = time;
      }
    }
    entry.name ||= "Unknown";
    return entry;
  }

  for (const row of rows) {
    const time = parseTimestamp(row?.timestamp);
    const from = cleanString(row?.replaced?.id, 100);
    const to = cleanString(row?.stealer?.id, 100);
    if (time == null || !from || !to || from === to) continue;
    const stealer = player(to, row.stealer, time);
    const replaced = player(from, row.replaced, time);
    stealer.steals++;
    replaced.lost++;
    history.push({ time, stealer, replaced });
  }

  const leaderboard = [...players.values()]
    .sort((a, b) => b.steals - a.steals || a.lost - b.lost || a.name.localeCompare(b.name))
    .map(({ name, steals, lost }, i) => ({ rank: i + 1, name, steals, lost, net: steals - lost }));
  const events = history.sort((a, b) => b.time - a.time)
    .map(({ time, stealer, replaced }) => ({ time, stealer: stealer.name, replaced: replaced.name }));
  return { ok: true, generated_at: Date.now(), leaderboard, events };
}

function createKickedRouter({
  db,
  kickedFile,
  fs,
  cleanString,
  logRouteError
}) {
  const router = express.Router();

  const path = require("path");
  const stealsFile = process.env.STEALS_FILE || path.join(path.dirname(kickedFile), "steals.json");
  const jailFile = process.env.JAIL_TIMES_FILE || path.join(path.dirname(kickedFile), "jail-times.json");
  router.get("/jail-times", history(jailFile, buildJailPayload));
  router.get("/kicked", history(kickedFile, buildKickedPayload));
  router.get("/steals", history(stealsFile, buildStealsPayload));

  function history(file, build) {
    return async (req, res) => {
      try {
        const raw = await fs.promises.readFile(file, "utf8");
        const rows = JSON.parse(raw.trim() || "[]");
        if (!Array.isArray(rows)) throw new Error("Expected an event array");

        const playerNames = new Map(
          db.prepare("SELECT player_id, display_name FROM ratings").all()
            .map(player => [String(player.player_id), player.display_name])
        );

        res.setHeader("Cache-Control", "public, max-age=5, stale-while-revalidate=15");
        res.json(build(rows, cleanString, playerNames));
      } catch (error) {
        if (build === buildJailPayload) {
          logRouteError("[/api/jail-times]", error);
          return res.status(503).json({ ok: false, error: "jail_times_unavailable" });
        }
        if (build === buildStealsPayload) {
          if (error.code === "ENOENT") return res.json(build([], cleanString, new Map()));
          logRouteError("[/api/steals]", error);
          return res.status(503).json({ ok: false, error: "steals_data_unavailable" });
        }
        logRouteError("[/api/kicked]", error);
        res.status(503).json({
          ok: false,
          error: "kicked_data_unavailable",
          summary: {
            kick_events: 0,
            missed_votes: 0,
            unique_players: 0
          },
          leaderboard: [],
          events: []
        });
      }
    };
  }

  return router;
}

module.exports = { buildKickedPayload, createKickedRouter };
