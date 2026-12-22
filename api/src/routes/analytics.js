"use strict";
const express = require("express");
const { Worker } = require("node:worker_threads");
const compression = require("compression");
const { reportsFor, reportHeaders, coldWait } = require("../lib/reportCache");

function createAnalyticsRouter({ db, positiveInt, sendError, logRouteError, reports }) {
  const router = express.Router();
  const cache = new Map();
  let catalog;
  let active;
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
      let entry = cache.get(map);
      if (!entry || entry.expires <= Date.now()) {
        if (active && active.map !== map) {
          res.setHeader("Retry-After", "3");
          return sendError(res, 503, "comparison_busy");
        }
        if (!active) {
          const worker = new Worker(require.resolve("../workers/roundComparison"), {
            workerData: { path: db.name, map }, resourceLimits: { maxOldGenerationSizeMb: 256 }
          });
          const timer = setTimeout(() => worker.terminate(), 30000);
          const pending = new Promise((resolve, reject) => {
            worker.once("message", ({ body, profiles }) => {
              cache.delete(map);
              if (cache.size >= 6) cache.delete(cache.keys().next().value);
              const value = { body, profiles, expires: Date.now() + 300000 };
              cache.set(map, value);
              resolve(value);
            });
            worker.once("error", reject);
            worker.once("exit", () => reject(new Error("Comparison stopped before returning data")));
          }).finally(() => { clearTimeout(timer); active = null; });
          active = { map, pending };
        }
        entry = await active.pending;
      }
      const player = req.query.player;
      res.type("json").send(player === undefined ? entry.body : entry.profiles.get(player) ?? "[]");
    } catch (error) {
      logRouteError("[/api/analytics/rounds]", error);
      sendError(res, 503, "comparison_unavailable");
    }
  });
  router.get("/analytics", compression({ threshold: 1024, level: 1 }), async (req, res) => {
    try {
      const limit = positiveInt(req.query.limit, 5, 1, 10);
      const report = await coldWait((reports || reportsFor(db)).get("analytics", limit));
      reportHeaders(res, report, "Analytics");
      res.send(report.body);
    } catch (error) {
      if (error.code !== "REPORT_WARMING") logRouteError("[/api/analytics]", error);
      res.setHeader("Retry-After", error.code === "REPORT_WARMING" ? "5" : "60");
      res.setHeader("Cache-Control", "no-store");
      sendError(res, 503, "analytics_warming");
    }
  });
  return router;
}
module.exports = { createAnalyticsRouter };
