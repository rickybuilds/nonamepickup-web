"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { fork } = require("node:child_process");
const { gzipSync, gunzip } = require("node:zlib");
const { promisify } = require("node:util");
const inflate = promisify(gunzip);
const { VERSION } = require("./reportStore");
const { hiddenPlayers } = require("./pageSnapshots");

const digest = value => createHash("sha256").update(value).digest("hex");
const ttl = 30 * 60_000;
const maxSize = 192 * 1024 * 1024;
function directory(filename) {
  const stat = fs.statSync(filename);
  const identity = digest(JSON.stringify([path.resolve(filename), stat.dev, stat.ino, stat.birthtimeMs, VERSION]));
  return path.join(process.env.REPORT_CACHE_DIR || path.resolve(__dirname, "../../.cache/reports"),
    "v3-reads-1", identity);
}

function key(url) {
  const pos = url.indexOf("?");
  if (pos === -1) return url;
  const query = new URLSearchParams(url.slice(pos + 1));
  if (url.slice(0, pos) === "/compare" && query.getAll("offset").length === 1 && query.get("offset") === "0") {
    query.delete("offset");
  }
  query.sort();
  return url.slice(0, pos) + (query.toString() ? "?" + query : "");
}

function revision(db) {
  return digest(JSON.stringify(db.prepare(`
    SELECT COUNT(*), MAX(created_at), (SELECT MAX(id) FROM main.match_kill_events),
      (SELECT MAX(id) FROM main.match_flag_events),
      (SELECT MAX(processed_at) FROM pickup_kill_rounds),
      (SELECT MAX(imported_at) FROM match_stat_imports WHERE status='ok'),
      (SELECT group_concat(quote(discord_id)||quote(steam_id)||quote(is_primary)) FROM player_steam_ids),
      (SELECT group_concat(quote(player_id)||quote(display_name)||quote(rating)) FROM ratings)
    FROM matches WHERE status='completed' AND match_type='pickup'
  `).raw().get()));
}

function privacy(db) { return digest(hiddenPlayers(db)); }

// Publish the index last. Readers never see an unfinished response.
function writer(db) {
  const dir = directory(db.name);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const index = { created: Date.now(), revision: revision(db), privacy: privacy(db), files: {} };
  let bytes = 0;
  function publish(file, data) {
    const temp = file + "." + process.pid + ".tmp";
    fs.writeFileSync(temp, data, { mode: 0o600 });
    fs.renameSync(temp, file);
  }
  return {
    save(url, value) {
      const json = typeof value === "string" ? value : JSON.stringify(value);
      const data = gzipSync(json, { level: 1 });
      if (bytes + data.length > maxSize) throw new Error("Prepared response size budget exhausted");
      bytes += data.length;
      const name = digest(data) + ".gz";
      publish(path.join(dir, name), data);
      index.files[key(url)] = name;
    },
    finish() {
      if (privacy(db) !== index.privacy || revision(db) !== index.revision) {
        throw new Error("Pickup or visibility data changed during preparation. Retry after imports finish.");
      }
      const retained = new Set(Object.values(index.files));
      if (!retained.size) throw new Error("No public responses prepared");
      publish(path.join(dir, "index.json"), JSON.stringify(index));
      for (const file of fs.readdirSync(dir)) {
        if (/^[0-9a-f]{64}\.gz$/.test(file) && !retained.has(file)) {
          const target = path.join(dir, file);
          try {
            if (fs.statSync(target).mtimeMs < Date.now() - ttl) fs.unlinkSync(target);
          } catch (error) {
            // A concurrent refresh can remove the stale file before stat or unlink.
            if (error.code !== "ENOENT") throw error;
          }
        }
      }
      console.log("[v3-reads] published", Object.keys(index.files).length, "responses,", bytes, "compressed bytes");
    }
  };
}

function startV3Reads(db) {
  if (!fs.existsSync(db.name) || db.memory || process.env.API_V3_READS === "0") return null;
  const dir = directory(db.name);
  const file = path.join(dir, "index.json");
  if (!fs.existsSync(file)) return null;
  let generation = 0, rebuild;
  let index, child, lastCheck = 0, current, closed = false, retryAt = 0;
  function latest() {
    if (Date.now() - lastCheck > 1000) {
      current = revision(db);
      lastCheck = Date.now();
    }
    return current;
  }
  function load() {
    try {
      const saved = JSON.parse(fs.readFileSync(file, "utf8"));
      if (saved.files && Number.isFinite(saved.created)) index = saved;
    } catch (err) { console.warn("[v3-reads]", err.message); }
  }
  load();
  try { latest(); } catch (err) { console.warn("[v3-reads]", err.message); }
  function refresh() {
    if (closed || child || !db.open || Date.now() < retryAt) return;
    try {
      if (index && Date.now() - index.created < ttl / 2 &&
          latest() === index.revision && privacy(db) === index.privacy) return;
      const started = generation;
      const background = require("./background");
      const release = background.acquire();
      if (!release) return;
      try {
        child = fork(require.resolve("../../scripts/prepareV3"), [], {
          detached: process.platform === "linux",
          env: { ...process.env, ELO_DB: db.name }, windowsHide: true,
          execArgv: ["--max-old-space-size=384"], stdio: ["ignore", "ignore", "inherit", "ipc"]
        });
      } catch (error) { release(); throw error; }
      child.once("close", release);
      background.watch(child, true);
      child.on("error", err => console.warn("[v3-reads]", err.message));
      child.once("close", code => {
        child = null;
        if (!closed && started !== generation) { refresh(); return; }
        if (!closed && code === 0) load();
        else retryAt = Date.now() + 5 * 60_000;
      });
    } catch (err) { console.warn("[v3-reads]", err.message); }
  }
  const timer = setInterval(refresh, 60000);
  timer.unref();
  async function serve(req, res, next) {
    if (req.method !== "GET" || !index) return next();
    const saved = index;
    const url = key(req.url);
    // Bridge live pickups with prepared ratings, still checking revision and privacy below.
    const maxAge = url.startsWith("/analytics/rounds?map=") ? 4 * ttl : ttl;
    if (Date.now() - saved.created >= maxAge) return next();
    const name = saved.files[url];
    try {
      if (!name && url.startsWith("/analytics/rounds?map=") && /^\/analytics\/rounds\?map=[^&]+&player=[^&]+$/.test(url)) {
        // The full profile index for this map was built together with the map.
        // A player with no qualifying rounds gets the same empty history as the router.
        if (saved.files[url.split("&")[0]] && saved.revision === latest() && saved.privacy === privacy(db)) {
          return res.set("X-Page-Snapshot", "prepared").json([]);
        }
      }
      if (!name || !/^[0-9a-f]{64}\.gz$/.test(name)) return next();
      if (saved.revision !== latest()) return next();
      let bytes = await fs.promises.readFile(path.join(dir, name));
      if (digest(bytes) + ".gz" !== name) return next();
      const gzip = req.acceptsEncodings("gzip", "identity") === "gzip";
      if (!gzip) bytes = await inflate(bytes, { maxOutputLength: 64 * 1024 * 1024 });
      if (saved !== index || saved.privacy !== privacy(db)) return next();
      res.vary("Accept-Encoding");
      res.set("Cache-Control", "private, no-store");
      res.set("X-Page-Snapshot", "prepared");
      if (gzip) res.set("Content-Encoding", "gzip");
      res.type("json").send(bytes);
    } catch (error) {
      if (res.headersSent) return next(error);
      console.warn("[v3-reads] live fallback", error.message);
      next();
    }
  }
  function invalidate() {
    generation++;
    index = null;
    lastCheck = retryAt = 0;
    clearTimeout(rebuild);
    rebuild = setTimeout(refresh, 1000).unref();
  }
  return { serve, invalidate, close() { closed = true; clearTimeout(rebuild); clearInterval(timer); child?.kill(); } };
}

module.exports = { startV3Reads, writer };
