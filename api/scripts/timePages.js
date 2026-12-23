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

// Use Node's HTTP client directly. Count connection setup and decompression
// in totalMs, with no discarded warm-up request or lazy fetch initialization.
const transport = require(new URL(origin).protocol === "https:" ? "node:https" : "node:http");
const { createGunzip } = require("node:zlib");
const { performance } = require("node:perf_hooks");
const agent = new transport.Agent({ keepAlive: true, maxSockets: 1 });
const ms = value => Number(value.toFixed(2));

function measure(path) {
  return new Promise((resolve, reject) => {
    let connectMs = 0;
    const start = performance.now();
    const req = transport.get(origin + "/api/" + path, {
      agent, headers: { "Accept-Encoding": "gzip" }, signal: AbortSignal.timeout(15000)
    }, async res => {
      const headersMs = performance.now() - start;
      const h = res.headers;
      try {
        const stream = h["content-encoding"] === "gzip" ? res.pipe(createGunzip()) : res;
        if (stream !== res) res.on("error", error => stream.destroy(error));
        const chunks = [];
        for await (const chunk of stream) chunks.push(chunk);
        const data = Buffer.concat(chunks);
        const elapsed = performance.now() - start;
        let ok = false;
        if (res.statusCode === 200 && h["content-type"]?.includes("application/json")) {
          try { ok = JSON.parse(data.toString("utf8"))?.ok !== false; } catch {}
        }
        resolve({
          path, status: res.statusCode, ok, timing: h["server-timing"],
          snapshot: h["x-page-snapshot"] || h["x-defense-cache"] || h["x-analytics-cache"] || null,
          reused: req.reusedSocket, connectMs, bytes: data.length, headersMs: ms(headersMs),
          totalMs: ms(elapsed), under100: ok && elapsed < 100
        });
      } catch (error) { reject(error); }
    });
    req.on("socket", socket => {
      if (socket.connecting) {
        socket.once(socket.encrypted ? "secureConnect" : "connect", () => {
          connectMs = ms(performance.now() - start);
        });
      }
    });
    req.on("error", reject);
  });
}

async function run() {
  let passed = 0, completed = 0;
  try {
    for (const path of paths) {
      const result = await measure(path);
      console.log(JSON.stringify(result));
      completed++;
      if (result.under100) passed++;
      if ([429, 502, 503].includes(result.status)) break;
    }
  } finally {
    agent.destroy();
    console.error("Below 100 ms: %d/%d (%d completed)", passed, paths.length, completed);
    if (passed !== paths.length) process.exitCode = 1;
  }
}

run().catch(error => { console.error(error.message); process.exitCode = 1; });
