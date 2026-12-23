"use strict";

const { Worker } = require("node:worker_threads");
const { positiveInt, nonNegativeInt } = require("../helpers/values");

// Compare the full set, including changes made by the separate bot process.
function hiddenPlayers(db) {
  return JSON.stringify(db.prepare(
    "SELECT player_id FROM user_prefs WHERE hide_elo <> 0 ORDER BY player_id"
  ).pluck().all());
}

function startPageSnapshots(db) {
  const pages = new Map();
  const worker = new Worker(require.resolve("../workers/pageSnapshots"), { workerData: db.name });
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

  return { serve, close: () => worker.terminate() };
}

module.exports = { startPageSnapshots, hiddenPlayers };
