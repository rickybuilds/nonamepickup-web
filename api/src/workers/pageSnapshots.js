"use strict";

const { parentPort, workerData } = require("node:worker_threads");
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
function refresh() {
  const cycleStart = Date.now();
  for (const [key, build, checkPrivacy] of [
    ["leaderboard", () => buildLeaderboard(db, 2000, 0, parseIdList), true],
    ["home", () => ({ ok: true, data: buildHome(db) }), true],
    ["stats/mostGamesAndTies", () => ({ ok: true, data: stats.mostGamesAndTies(db) })],
    ["stats/players", () => ({ ok: true, data: stats.activePlayers(db) })],
    ["stats/streaks", () => ({ ok: true, data: stats.streaks(db) })],
    ["stats/mvps", () => ({ ok: true, data: stats.mvps(db, 5) })],
    ["stats/matchOutcomes", () => ({ ok: true, data: stats.matchOutcomes(db) })],
    ["stats/capture-ratings", () => ({ ok: true, data: stats.captureRatings(db) })]
  ]) {
    const started = Date.now();
    try {
      const { hidden, payload } = read(build, checkPrivacy);
      parentPort.postMessage({ key, started, hidden, body: JSON.stringify(payload) });
    } catch (error) {
      console.error("[page-snapshots]", key, error.message);
    }
  }
  const elapsed = Date.now() - cycleStart;
  if (elapsed >= 10000 || process.env.API_TIMING_ALL === "1") {
    console.log("[page-snapshots] refresh ms", elapsed);
  }
  if (workerData.once) { db.close(); return; }
  setTimeout(refresh, Math.max(3000, 10000 - elapsed));
}

refresh();
