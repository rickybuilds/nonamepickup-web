"use strict";

const { Worker } = require("node:worker_threads");
const { positiveInt, nonNegativeInt } = require("../helpers/values");

// Compare the full set, including changes made by the separate bot process.
function hiddenPlayers(db) {
  return JSON.stringify(db.prepare(
    "SELECT player_id FROM user_prefs WHERE hide_elo <> 0 ORDER BY player_id"
  ).pluck().all());
}

const workerPath = require.resolve("../workers/pageSnapshots");
const { storeFor } = require("./reportStore");

function buildStartupPages(path) {
  return new Promise((resolve, reject) => {
    const pages = [];
    const worker = new Worker(workerPath, { workerData: { path, once: true } });
    worker.on("message", page => pages.push(page));
    worker.once("error", reject);
    worker.once("exit", code => {
      if (code || pages.length !== 8) return reject(new Error("Incomplete page preparation"));
      resolve(pages);
    });
  });
}

function startPageSnapshots(db) {
  const pages = new Map();
  const ready = storeFor(db.name).loadPages().then(saved => {
    for (const page of saved) {
      if (!page || typeof page.body !== "string" || !Number.isFinite(page.started) ||
          page.started > Date.now() || Date.now() - page.started > 15000 || pages.has(page.key)) continue;
      if (["leaderboard", "home"].includes(page.key) && typeof page.hidden !== "string") continue;
      if (JSON.parse(page.body)?.ok !== true) continue;
      pages.set(page.key, page);
    }
    if (pages.size) console.log("[startup-pages] restored", pages.size);
  }).catch(error => console.warn("[startup-pages]", error.message));
  const worker = new Worker(workerPath, { workerData: { path: db.name } });
  worker.on("message", page => pages.set(page.key, page));
  worker.on("error", error => console.error("[page-snapshots]", error.message));
  worker.on("exit", () => pages.clear());
  worker.unref();

  function serve(req, res, next) {
    const key = req.route.path.slice(5);
    if (key === "leaderboard" && (positiveInt(req.query.limit, 50, 1, 2000) !== 2000 ||
        nonNegativeInt(req.query.days, 30, 3650) !== 0)) return next();
    if (key === "stats/mvps" && Number(req.query.limit) !== 5) return next();
    const page = pages.get(key);
    if (!page || Date.now() - page.started > 15000 || (page.hidden != null && page.hidden !== hiddenPlayers(db))) {
      res.set("X-Page-Snapshot", "miss");
      return next();
    }
    res.set("X-Page-Snapshot", "hit");
    res.type("json").send(page.body);
  }

  return { serve, ready, close: () => worker.terminate() };
}

module.exports = { startPageSnapshots, buildStartupPages, hiddenPlayers };
