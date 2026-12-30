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

// Pickup notifications are hints. Check the actual inputs as well, since other
// connections can correct old rows, change names or edit Steam links in place.
const { createHash } = require("node:crypto");
const version = db.prepare("PRAGMA data_version").pluck();
const fingerprint = db.transaction(() => {
  const hashes = new Map();
  const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").pluck().all());
  const inputs = {
    matches: "match_id,created_at,status,match_type,map_name,blue_ids,red_ids,winner,score_blue,score_red,nn_mvp_status,nn_mvp_player_key,nn_mvp_display_name,nn_mvp_steam_id",
    rating_changes: "player_id,match_id,ts,before,after,delta",
    ratings: "player_id,display_name,rating",
    user_prefs: "player_id,hide_elo",
    player_steam_ids: "discord_id,steam_id,is_primary",
    steam_profiles: "steam_id,steam_id64,personaname,profileurl,avatar,avatarmedium,avatarfull",
    discord_names: "discord_id,display_name,global_name,username",
    match_round_mvps: "match_id,mvp_display_name,mvp_player_key,steam_id",
    match_player_stats: "match_id,player_key,steam_id,flag_captures"
  };
  for (const [table, fields] of Object.entries(inputs)) {
    if (!tables.has(table)) continue;
    const hash = createHash("sha256");
    const available = new Set(db.pragma("table_info(" + table + ")").map(c => c.name));
    const columns = fields.split(",").filter(name => available.has(name));
    if (!columns.length) continue;
    // Stream only fields used by page builders. Ignore analytics, queue writes
    // and timestamp-only profile updates. Never retain a second copy of stats.
    const rows = db.prepare("SELECT json_array(" + columns.join(",") + ") FROM " + table + " NOT INDEXED").pluck();
    for (const row of rows.iterate()) hash.update(row);
    hashes.set(table, hash.digest("hex"));
  }
  return hashes;
});

// >= cutoff drops a match one second after its anniversary. The leaderboard
// active flag uses strict > instead, so it changes at the anniversary itself.
const windows = {
  mapaverages: [604801, 2592001],
  home: [86401, 604801, 2592001],
  topplayers: [2592001],
  "stats/players": [2592001],
  leaderboard: [2592000],
  "leaderboard:7": [604801, 2592000]
};
function nextExpiry(key, now) {
  if (!windows[key]) return Infinity;
  const first = db.prepare("SELECT MIN(created_at) FROM matches WHERE status='completed' AND match_type='pickup' AND created_at > ?").pluck();
  return Math.min(...windows[key].map(offset => {
    const time = first.get(Math.floor(now / 1000) - offset);
    return time == null ? Infinity : (time + offset) * 1000;
  }));
}

const games = ["matches", "ratings", "rating_changes"];
const mvps = [...games, "player_steam_ids", "match_round_mvps"];
const rankings = [...mvps, "user_prefs", "steam_profiles"];
const dependencies = {
  topplayers: [...games, "user_prefs"],
  mapaverages: ["matches"],
  leaderboard: rankings,
  "leaderboard:7": rankings,
  home: [...mvps, "user_prefs"],
  "stats/mostGamesAndTies": games,
  "stats/players": games,
  "stats/streaks": games,
  "stats/mvps:10": mvps,
  "stats/matchOutcomes": ["matches"],
  "stats/capture-ratings": ["matches", "ratings", "discord_names", "player_steam_ids", "match_player_stats"]
};

const { setTimeout: pause } = require("node:timers/promises");
let timer, seen, signature, running = false, pending = false;
const deadlines = new Map();
const background = require("../lib/background");
background.lowPriority();
async function refresh() {
  if (workerData.once) return buildPages();
  const release = background.acquire();
  if (!release) {
    timer = setTimeout(refresh, 15000);
    return;
  }
  try { await buildPages(); } finally { release(); }
}
async function buildPages() {
  running = true;
  const cycleStart = Date.now();
  let reason = "window";
  if (!workerData.once) {
    try {
      const current = version.get();
      if (current !== seen) {
        const next = fingerprint();
        for (const [key, tables] of Object.entries(dependencies)) {
          if (signature && tables.every(table => next.get(table) === signature.get(table))) continue;
          reason = signature ? "data" : "startup";
          deadlines.delete(key);
        }
        signature = next;
        seen = current;
      }
    } catch (error) {
      console.error("[page-snapshots] input check", error.message);
      running = false;
      timer = setTimeout(refresh, 30000);
      return;
    }
  }
  let built = 0;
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
    if (deadlines.get(key) > Date.now()) continue;
    // Leave time for voice and HTTP work between builds on the single CPU.
    if (built && !workerData.once) await pause(250);
    if (!workerData.once && background.live()) {
      running = false;
      timer = setTimeout(refresh, 15000);
      return;
    }
    const started = Date.now();
    try {
      const expiry = workerData.once ? Infinity : nextExpiry(key, started);
      const { hidden, payload } = read(build, checkPrivacy);
      const body = JSON.stringify(payload);
      // Compress once per refresh, off the request thread. Base64 survives
      // both worker messaging and the short-lived restart snapshot.
      const gzip = body.length > 32768 ? gzipSync(body, { level: 1 }).toString("base64") : undefined;
      parentPort.postMessage({ key, started, hidden, body, gzip });
      if (key === "stats/mvps:10") {
        const data = { ...payload.data, leaders: payload.data.leaders.slice(0, 5) };
        parentPort.postMessage({ key: "stats/mvps", started, hidden, body: JSON.stringify({ ok: true, data }) });
      }
      deadlines.set(key, expiry);
      built++;
    } catch (error) {
      deadlines.set(key, Date.now() + 60000);
      if (!workerData.once) parentPort.postMessage({ failed: key });
      console.error("[page-snapshots]", key, error.message);
    }
  }
  const elapsed = Date.now() - cycleStart;
  if (workerData.once) { db.close(); return; }
  if (built) console.log("[page-snapshots] refresh ms", elapsed, "pages", built, "reason", reason);
  // Recheck external writes at most every five minutes while idle. No rebuild on
  // an unchanged signature. Wake sooner for rolling windows or pickup events.
  const untilExpiry = Math.min(...deadlines.values()) - Date.now();
  running = false;
  timer = setTimeout(refresh, pending ? 1500 : Math.max(250, Math.min(300000, untilExpiry)));
  pending = false;
}

if (!workerData.once) parentPort.on("message", () => {
  if (running) { pending = true; return; }
  clearTimeout(timer);
  timer = setTimeout(refresh, 1500);
});
refresh();
