"use strict";

const { parentPort, workerData } = require("node:worker_threads");
const { gzipSync } = require("node:zlib");
const Database = require("better-sqlite3");
const { hiddenPlayers } = require("../lib/pageSnapshots");
const { buildHome } = require("../routes/home");
const { buildLeaderboard } = require("../routes/leaderboard");
const { parseIdList } = require("../helpers/values");

const stats = require("../routes/stats");
const db = new Database(workerData.path, { readonly: true });
const read = db.transaction((build, checkPrivacy) => ({
  hidden: checkPrivacy ? hiddenPlayers(db) : null, payload: build()
}));

// No overlapping refreshes. Each payload and its visibility rules share a WAL snapshot.
let timer, generation = 0;
function refresh() {
  const cycleStart = Date.now();
  for (const [key, build, checkPrivacy] of [
    ["topplayers", () => ({ ok: true, data: require("../routes/players").topPlayers(db, Math.floor(Date.now() / 1000) - 30 * 86400) }), true],
    ["mapaverages", () => ({ ok: true, data: require("../routes/maps").mapAverages(db) })],
    ["leaderboard", () => buildLeaderboard(db, 2000, 0, parseIdList), true],
    ["leaderboard:7", () => buildLeaderboard(db, 2000, 7, parseIdList), true],
    ["home", () => ({ ok: true, data: buildHome(db) }), true],
    ["stats/mostGamesAndTies", () => ({ ok: true, data: stats.mostGamesAndTies(db) })],
    ["stats/players", () => ({ ok: true, data: stats.activePlayers(db) })],
    ["stats/streaks", () => ({ ok: true, data: stats.streaks(db) })],
    ["stats/mvps:10", () => ({ ok: true, data: stats.mvps(db, 10) })],
    ["stats/matchOutcomes", () => ({ ok: true, data: stats.matchOutcomes(db) })],
    ["stats/capture-ratings", () => ({ ok: true, data: stats.captureRatings(db) })]
  ]) {
    const started = Date.now();
    try {
      const { hidden, payload } = read(build, checkPrivacy);
      const body = JSON.stringify(payload);
      // Compress once per refresh, off the request thread. Base64 survives
      // both worker messaging and the short-lived restart snapshot.
      const gzip = body.length > 32768 ? gzipSync(body, { level: 1 }).toString("base64") : undefined;
      parentPort.postMessage({ generation, key, started, hidden, body, gzip });
      if (key === "stats/mvps:10") {
        const data = { ...payload.data, leaders: payload.data.leaders.slice(0, 5) };
        parentPort.postMessage({ generation, key: "stats/mvps", started, hidden, body: JSON.stringify({ ok: true, data }) });
      }
    } catch (error) {
      console.error("[page-snapshots]", key, error.message);
    }
  }
  const elapsed = Date.now() - cycleStart;
  if (elapsed >= 10000 || process.env.API_TIMING_ALL === "1") {
    console.log("[page-snapshots] refresh ms", elapsed);
  }
  if (workerData.once) { db.close(); return; }
  timer = setTimeout(refresh, Math.max(3000, 10000 - elapsed));
}

if (!workerData.once) parentPort.on("message", next => {
  generation = next;
  clearTimeout(timer);
  timer = setTimeout(refresh, 50);
});
refresh();
