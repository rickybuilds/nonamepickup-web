"use strict";

// Sequential public reads. Reuse connections and consume each full response.
const origin = new URL(process.argv[2]).origin;
const paths = process.argv.length > 3 ? process.argv.slice(3) : [
  "home", "queue", "matches?limit=20", "matches?limit=50&includePending=1",
  "player-identities", "leaderboard?limit=2000&days=0", "analytics?limit=5",
  "mapaverages", "topplayers?days=30", "stats/summary", "stats/players",
  "stats/mostGamesAndTies", "stats/streaks", "stats/mvps?limit=5",
  "stats/matchOutcomes", "stats/capture-ratings", "stats/defense-ratings?detail=summary"
];

async function measure() {
  for (const path of paths) {
    const start = performance.now();
    try {
      const res = await fetch(origin + "/api/" + path, {
        redirect: "error", signal: AbortSignal.timeout(15000)
      });
      const headers = performance.now();
      const data = await res.arrayBuffer();
      const elapsed = performance.now() - start;
      const ok = res.ok && res.headers.get("content-type")?.includes("application/json");
      console.log(JSON.stringify({
        path, status: res.status, ok, timing: res.headers.get("server-timing"),
        snapshot: res.headers.get("x-page-snapshot"), bytes: data.byteLength,
        headersMs: Number((headers - start).toFixed(2)), totalMs: Number(elapsed.toFixed(2)),
        under100: Boolean(ok && elapsed < 100)
      }));
      if (res.status === 429 || res.status === 502 || res.status === 503) break;
    } catch (error) {
      console.error(path, error.message);
      process.exitCode = 1;
      break;
    }
  }
}

measure();
