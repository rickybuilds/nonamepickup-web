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
      if (code || pages.length !== 12) return reject(new Error("Incomplete page preparation"));
      resolve(pages);
    });
  });
}

function startPageSnapshots(db) {
  const pages = new Map();
  function install(page) {
    if (page.gzip) page.gzip = Buffer.from(page.gzip, "base64");
    pages.set(page.key, page);
  }
  let worker, timer, closed = false, invalidated = false;
  function startWorker() {
    if (closed) return;
    worker = new Worker(workerPath, { workerData: { path: db.name } });
    worker.on("message", page => {
      if (page.failed) {
        pages.delete(page.failed);
        if (page.failed === "stats/mvps:10") pages.delete("stats/mvps");
      } else install(page);
    });
    worker.on("error", error => console.error("[page-snapshots]", error.message));
    worker.on("exit", () => { worker = null; pages.clear(); });
    worker.unref();
  }
  const ready = storeFor(db.name).loadPages().then(saved => {
    if (invalidated) return;
    for (const page of saved) {
      if (!page || typeof page.body !== "string" || !Number.isFinite(page.started) ||
          page.started > Date.now() || Date.now() - page.started > 15000 || pages.has(page.key)) continue;
      if (["topplayers", "leaderboard", "leaderboard:7", "home"].includes(page.key) && typeof page.hidden !== "string") continue;
      if (JSON.parse(page.body)?.ok !== true) continue;
      install(page);
    }
    if (pages.size) console.log("[startup-pages] restored", pages.size);
  }).catch(error => console.warn("[startup-pages]", error.message));
  ready.then(() => {
    if (closed || worker) return;
    // Avoid competing with the first visitors when all 12 startup pages are fresh.
    const oldest = Math.min(...Array.from(pages.values(), page => page.started));
    const delay = pages.size === 12 ? Math.min(5000, oldest + 6000 - Date.now()) : 0;
    if (delay > 0) timer = setTimeout(startWorker, delay).unref();
    else startWorker();
  });

  function serve(req, res, next) {
    let key = req.route.path.slice(5);
    if (key === "topplayers" && positiveInt(req.query.days, 30, 1, 3650) !== 30) return next();
    if (key === "leaderboard") {
      if (positiveInt(req.query.limit, 50, 1, 2000) !== 2000) return next();
      const days = nonNegativeInt(req.query.days, 30, 3650);
      if (days === 7) key += ":7";
      else if (days !== 0) return next();
    }
    if (key === "stats/mvps") {
      const limit = Number(req.query.limit) || 10;
      if (limit === 10) key += ":10";
      else if (limit !== 5) return next();
    }
    const page = pages.get(key);
    if (!page || (page.hidden != null && page.hidden !== hiddenPlayers(db))) {
      res.set("X-Page-Snapshot", "miss");
      return next();
    }
    res.set("X-Page-Snapshot", "hit");
    res.type("json");
    if (page.gzip) {
      res.vary("Accept-Encoding");
      if (req.acceptsEncodings("gzip", "identity") === "gzip") {
        return res.set("Content-Encoding", "gzip").send(page.gzip);
      }
    }
    return res.send(page.body);
  }

  function invalidate() {
    // Keep serving the last good result during a rebuild. Privacy is still
    // checked against the live database on every sensitive request.
    invalidated = true;
    clearTimeout(timer);
    if (!worker) startWorker();
    else worker.postMessage("check");
  }
  return { serve, ready, invalidate, close() { closed = true; clearTimeout(timer); return worker?.terminate(); } };
}

module.exports = { startPageSnapshots, buildStartupPages, hiddenPlayers };
