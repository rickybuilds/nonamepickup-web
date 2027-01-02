"use strict";
const express = require("express");
const compression = require("compression");
const { Worker } = require("node:worker_threads");
const { registerReport } = require("../helpers/reportRoute");
const { singleClassRounds } = require("../lib/roundClasses");

function createAnalyticsRouter({ db, positiveInt, sendError, logRouteError, reports }) {
  const router = express.Router();
  registerReport(router, "/analytics", { db, reports, sendError, logRouteError }, {
    kind: "analytics", prefix: "Analytics", warming: "analytics_warming",
    args: req => [positiveInt(req.query.limit, 5, 1, 10)]
  });
  const cache = new Map();
  router.get("/analytics/player/:id", compression(), (req, res) => {
    try {
      const data = db.prepare(`
        WITH links AS (
          SELECT steam_id FROM player_steam_ids
          WHERE CAST(discord_id AS TEXT) = ? AND steam_id != ''
        ), appearances AS (
          SELECT match_id, round_num, player_key, kills, enemy_damage AS damage,
            flag_captures AS caps, flag_touches AS touches, initial_touches,
            flag_time_seconds AS flag_time, conc_jumps, suicides, team_kills, team_damage
          FROM match_player_round_stats
          WHERE player_key IN (SELECT steam_id FROM links) OR steam_id IN (SELECT steam_id FROM links)
        ), classes AS (${singleClassRounds(true)})
        SELECT a.match_id, a.round_num, m.map_name, m.created_at, c.only_class AS class,
          a.kills, a.damage, a.caps, a.touches, a.initial_touches, a.flag_time,
          a.conc_jumps, a.suicides, a.team_kills, a.team_damage
        FROM appearances a JOIN classes c USING(match_id, round_num, player_key)
        JOIN matches m USING(match_id)
        WHERE m.status = 'completed'
        ORDER BY m.created_at DESC, a.match_id, a.round_num
      `).all(req.params.id);
      res.json({ ok: true, data });
    } catch (error) {
      logRouteError("[/api/analytics/player]", error);
      sendError(res, 500, "player_analytics_unavailable");
    }
  });
  router.get("/analytics/history-stars", (req, res) => {
    const { player, matches } = req.query;
    const ids = typeof matches === "string" ? matches.split(",") : [];
    if (typeof player !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(player) ||
        !ids.length || ids.length > 10 || ids.some(id => !/^[a-zA-Z0-9_-]{1,64}$/.test(id))) {
      return sendError(res, 400, "invalid_history");
    }
    try {
      res.set("Cache-Control", "private, no-store");
      res.json(require("../lib/roundStars").historyStars(db, player, ids));
    } catch (error) {
      logRouteError("[/api/analytics/history-stars]", error);
      sendError(res, 500, "history_unavailable");
    }
  });
  let catalog;
  let active, generation = 0;
  router.get("/analytics/rounds", compression({ level: 1 }), async (req, res) => {
    try {
      const map = req.query.map;
      if (!catalog || catalog.expires <= Date.now()) {
        const maps = db.prepare(`SELECT DISTINCT m.map_name FROM matches m
          WHERE m.status='completed' AND trim(m.map_name) NOT IN ('','(unknown)')
          AND m.match_id IN (SELECT DISTINCT match_id FROM match_player_classes)
          ORDER BY m.map_name COLLATE NOCASE`).pluck().all();
        catalog = { maps, expires: Date.now() + 300000 };
      }
      const { maps } = catalog;
      if (map === undefined) return res.json(maps);
      if (!maps.includes(map)) return sendError(res, 400, "invalid_map");
      try {
        const saved = req.app?.locals?.roundCache?.read(map, req.query.player);
        if (saved !== undefined) return res.set("X-Round-Cache", "hit").type("json").send(saved);
      } catch (error) {
        logRouteError("[round-cache] read", error);
      }
      let entry = cache.get(map);
      if (!entry || entry.expires <= Date.now()) {
        if (active && (active.map !== map || active.generation !== generation)) {
          res.setHeader("Retry-After", "3");
          return sendError(res, 503, "comparison_busy");
        }
        if (!active) {
          const started = generation;
          const background = require("../lib/background");
          const release = background.acquire("analytics");
          if (!release) {
            if (entry) {
              return res.type("json").send(req.query.player === undefined ? entry.body : entry.profiles.get(req.query.player) ?? "[]");
            }
            res.setHeader("Retry-After", "30");
            return sendError(res, 503, "comparison_busy");
          }
          let worker;
          try {
            worker = new Worker(require.resolve("../workers/roundComparison"), {
              workerData: { path: db.name, map }, resourceLimits: { maxOldGenerationSizeMb: 256 }
            });
          } catch (error) { release(); throw error; }
          const monitor = setInterval(() => { if (background.analyticsBusy()) worker.terminate(); }, 1500);
          worker.once("exit", () => { clearInterval(monitor); release(); });
          const timer = setTimeout(() => worker.terminate(), 30000);
          const pending = new Promise((resolve, reject) => {
            worker.once("message", ({ body, profiles }) => {
              cache.delete(map);
              if (cache.size >= 6) cache.delete(cache.keys().next().value);
              const value = { body, profiles, expires: Date.now() + 300000 };
              if (generation === started) cache.set(map, value);
              resolve(value);
            });
            worker.once("error", reject);
            worker.once("exit", () => reject(new Error("Comparison stopped before returning data")));
          }).finally(() => { clearTimeout(timer); active = null; });
          active = { map, pending, generation };
        }
        entry = await active.pending;
      }
      const player = req.query.player;
      res.type("json").send(player === undefined ? entry.body : entry.profiles.get(player) ?? "[]");
    } catch (error) {
      logRouteError("[/api/analytics/rounds]", error);
      res.setHeader("Retry-After", "30");
      sendError(res, 503, "comparison_unavailable");
    }
  });
  router.invalidate = () => { catalog = null; cache.clear(); generation++; };
  return router;
}
module.exports = { createAnalyticsRouter };
