"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { Worker } = require("node:worker_threads");
const Database = require("better-sqlite3");
const background = require("./background");
const { hiddenPlayers } = require("./pageSnapshots");

function digest(value) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

// Never reuse a snapshot across visibility changes or account relinks.
function audience(db) {
  return digest([hiddenPlayers(db), db.prepare(
    "SELECT steam_id,discord_id FROM player_steam_ids ORDER BY steam_id,discord_id"
  ).raw().all()]);
}

function openRoundStore(db) {
  const stat = fs.statSync(db.name);
  const dir = process.env.REPORT_CACHE_DIR || path.resolve(__dirname, "../../.cache/reports");
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  // Bump the format when the scoring formula or public payload changes.
  const id = digest([path.resolve(db.name), stat.dev, stat.ino, stat.birthtimeMs, 2]);
  const file = path.join(dir, "rounds-" + id + ".sqlite");
  const store = new Database(file, { timeout: 100 });
  store.pragma("journal_mode = WAL");
  store.exec(`CREATE TABLE IF NOT EXISTS maps(map TEXT PRIMARY KEY, audience TEXT, revision TEXT, body TEXT);
    CREATE TABLE IF NOT EXISTS profiles(map TEXT, player TEXT, body TEXT, PRIMARY KEY(map,player))`);
  return store;
}

function startRoundCache(db, published) {
  const store = openRoundStore(db);
  const file = store.name;
  const requested = new Set();
  const full = store.prepare("SELECT body FROM maps WHERE map=? AND audience=?").pluck();
  const profile = store.prepare(`SELECT coalesce(p.body,'[]') FROM maps m LEFT JOIN profiles p
    ON p.map=m.map AND p.player=? WHERE m.map=? AND m.audience=?`).pluck();
  let timer, worker, closed = false, dirty = false;
  function schedule(delay) {
    if (closed) return;
    if (worker) { dirty = true; return; }
    clearTimeout(timer);
    timer = setTimeout(run, delay).unref();
  }
  function run() {
    const release = background.acquire("analytics");
    if (!release) return schedule(5000);
    try {
      worker = new Worker(require.resolve("../workers/cacheRounds"), {
        workerData: { path: db.name, file, requested: [...requested] },
        resourceLimits: { maxOldGenerationSizeMb: 256 }
      });
    } catch (error) {
      release();
      console.warn("[round-cache]", error.message);
      return schedule(30000);
    }
    let done = false, count = 0;
    const monitor = setInterval(() => { if (background.analyticsBusy()) worker.terminate(); }, 1500);
    const timeout = setTimeout(() => worker.terminate(), 60000);
    worker.on("message", message => {
      if (message === "done") done = true;
      else {
        requested.delete(message.map);
        count++;
      }
    });
    worker.once("error", error => console.warn("[round-cache]", error.message));
    worker.once("exit", () => {
      clearInterval(monitor);
      clearTimeout(timeout);
      release();
      worker = null;
      if (closed) return;
      if (count) {
        console.info("[round-cache] refreshed", count, "maps");
        published();
      }
      schedule(dirty || (!done && count) ? 1000 : done ? 300000 : 30000);
      dirty = false;
    });
  }
  schedule(1000);
  return {
    read(map, player) {
      const key = audience(db);
      const body = player === undefined ? full.get(map, key) : profile.get(String(player), map, key);
      if (body === undefined && !requested.has(map) && requested.size < 16) {
        requested.add(map);
        schedule(1000);
      }
      return body;
    },
    refresh() { schedule(1000); },
    close() { closed = true; clearTimeout(timer); worker?.terminate(); store.close(); }
  };
}

module.exports = { startRoundCache, openRoundStore, audience, digest };
