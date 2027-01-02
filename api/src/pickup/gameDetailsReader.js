"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const Database = require("better-sqlite3");
const { createHash } = require("node:crypto");
const { gunzip, gzip } = require("node:zlib");
const { promisify } = require("node:util");
const { VERSION, recordInventory } = require("./tacticalPlayback");

// Older packages retained inventory in their sampled tracks only.
function addInventory(players, source) {
  if (!Array.isArray(source?.fields) || source.stride !== source.fields.length) return;
  const [time, first, second, weapon] = ["time_ms", "gren1_count", "gren2_count", "weapon"]
    .map(field => source.fields.indexOf(field));
  if (time < 0) return;
  for (const player of players) {
    const frames = source.tracks?.[player.id];
    if (player.inventory || !Array.isArray(frames)) continue;
    const names = source.weaponNames?.[player.id];
    for (let i = 0; i + source.stride <= frames.length; i += source.stride) {
      recordInventory(player, frames[i + time], first < 0 ? null : frames[i + first],
        second < 0 ? null : frames[i + second], weapon < 0 ? "" : names?.[frames[i + weapon]]);
    }
  }
}
const { parseCsv } = require("./csv");
const { concEndpointsFromTracks } = require("./concEndpoints");

const decode = promisify(gunzip), encode = promisify(gzip);
const MAX_STORED_BYTES = 64 * 1024 * 1024;
const MAX_DECODED_BYTES = 128 * 1024 * 1024;
const MAX_CACHE_BYTES = 16 * 1024 * 1024;
const MAX_CACHE_ENTRIES = 8;
const hash = bytes => createHash("sha256").update(bytes).digest("hex");

// Persist only the already validated public playback. Its identity includes
// the package digest, source, round, map and conversion format.
const playbackDir = path.join(process.env.REPORT_CACHE_DIR || path.resolve(__dirname, "../../.cache/reports"), "playback");
async function loadPlayback(file) {
  try {
    const bytes = await fs.readFile(file);
    const gzip = bytes.subarray(64);
    if (gzip.length && gzip.length <= MAX_CACHE_BYTES && hash(gzip) === bytes.toString("ascii", 0, 64)) return gzip;
  } catch { /* normal cache miss */ }
}

async function storePlayback(file, gzip) {
  const temp = file + "." + process.pid + ".tmp";
  try {
    await fs.mkdir(playbackDir, { recursive: true, mode: 0o700 });
    await fs.writeFile(temp, Buffer.concat([Buffer.from(hash(gzip)), gzip]), { mode: 0o600, flag: "wx" });
    await fs.rename(temp, file);
    const files = (await fs.readdir(playbackDir)).filter(name => /^[a-f0-9]{64}\.bin$/.test(name));
    if (files.length > 128) {
      const dates = await Promise.all(files.map(async name => {
        const pathName = path.join(playbackDir, name);
        return { pathName, time: (await fs.stat(pathName)).mtimeMs };
      }));
      for (const entry of dates.sort((a,b) => b.time - a.time).slice(128)) await fs.unlink(entry.pathName);
    }
  } catch { /* A read-only or full cache must not break playback. */ }
  finally { await fs.unlink(temp).catch(() => {}); }
}

function createGameDetailsReader(filename, { disk = false, offline = false } = {}) {
  const cache = new Map(), pending = new Map();
  let cacheBytes = 0;

  async function read(matchId, round) {
    if (!filename) return null;
    let db, row, payload;
    try {
      // No persistent handle: replacing an offline-built database does not leave
      // this process reading the old inode. Never create a missing database.
      db = new Database(filename, { readonly: true, fileMustExist: true });
      if (db.pragma("application_id", { simple: true }) !== 1195656268 ||
          db.pragma("user_version", { simple: true }) !== 1) throw new Error("Unsupported game-details schema");
      db.transaction(() => {
        row = db.prepare(`SELECT r.id,r.revision,r.source_sha256,r.map,p.payload_sha256,
          length(p.payload) AS bytes FROM detail_rounds r JOIN detail_packages p ON p.round_id=r.id
          WHERE r.match_id=? AND r.round_number=? AND p.format='game-details-pilot-v1'
            AND p.encoding='json+gzip' ORDER BY r.id DESC LIMIT 1`).get(matchId, round);
        if (!row) return;
        if (!/^[a-f0-9]{64}$/.test(row.revision) || !/^[a-f0-9]{64}$/.test(row.source_sha256) ||
            !/^[a-f0-9]{64}$/.test(row.payload_sha256) || row.bytes < 1 || row.bytes > MAX_STORED_BYTES) {
          throw new Error("Invalid game-details package metadata");
        }
        const key = `${matchId}:${round}:${row.revision}:${row.payload_sha256}`;
        if (!disk && !cache.has(key) && !pending.has(key)) {
          payload = db.prepare("SELECT payload FROM detail_packages WHERE round_id=?").get(row.id).payload;
        }
      })();
    } catch (error) {
      if (error.code === "SQLITE_CANTOPEN" || error.code === "ENOENT") return null;
      throw error;
    } finally { db?.close(); }
    if (!row) return null;
    const key = `${matchId}:${round}:${row.revision}:${row.payload_sha256}`;
    if (cache.has(key)) {
      const result = cache.get(key);
      cache.delete(key); cache.set(key, result);
      return result;
    }
    if (pending.has(key)) return pending.get(key);
    const work = (async () => {
      const etag = `"tactical-db-v${VERSION}-conc3-inventory1-gzip2-${row.revision}-${row.payload_sha256}"`;
      const file = path.join(playbackDir, hash(JSON.stringify([key, etag, row.source_sha256, row.map])) + ".bin");
      if (disk) {
        const gzip = await loadPlayback(file);
        if (gzip) return { gzip, etag };
        const sourceDb = new Database(filename, { readonly: true, fileMustExist: true });
        try {
          payload = sourceDb.prepare("SELECT payload FROM detail_packages WHERE round_id=? AND payload_sha256=? AND length(payload)=?")
            .get(row.id, row.payload_sha256, row.bytes)?.payload;
        } finally { sourceDb.close(); }
      }
      if (!Buffer.isBuffer(payload) || hash(payload) !== row.payload_sha256) throw new Error("Game-details package checksum mismatch");
      const source = JSON.parse((await decode(payload, { maxOutputLength: MAX_DECODED_BYTES })).toString("utf8"));
      const playback = source.playback;
      if (source.format !== "game-details-pilot-v1" || source.source?.sha256 !== row.source_sha256 ||
          source.source?.manifest?.match_id !== matchId || source.source.manifest.round !== round ||
          playback?.version !== VERSION || playback.stride !== 10 || playback.matchId !== matchId ||
          playback.round !== round || playback.sha256 !== row.source_sha256 || playback.map !== row.map ||
          !Array.isArray(playback.players) || !playback.players.length || !Array.isArray(playback.events)) {
        throw new Error("Invalid game-details playback identity or format");
      }
      // The package also contains private companion analytics, raw CSVs and
      // conversion metadata. Only the embedded public playback leaves this reader.
      if (playback.concPositionVersion !== 2 &&
          typeof source.rawCsv?.["projectile_defs.csv"] === "string") {
        const corrected = concEndpointsFromTracks(parseCsv(source.rawCsv["projectile_defs.csv"], "projectiles"),
          source.tracks?.projectiles, Math.max(100, playback.sampleIntervalMs || 100), playback.players);
        if (corrected) {
          playback.events = playback.events.filter(event => event.type !== "conc-endpoint")
            .concat(corrected).sort((a, b) => a.time - b.time);
          playback.concPositionVersion = 2;
        }
      }
      addInventory(playback.players, source.tracks?.players);
      const result = { gzip: await encode(JSON.stringify(playback), { level: offline ? 6 : 1 }), etag };
      if (disk && result.gzip.length <= MAX_CACHE_BYTES) await storePlayback(file, result.gzip);
      return result;
    })().then(result => {
      if (result.gzip.length <= MAX_CACHE_BYTES) {
        while (cache.size >= MAX_CACHE_ENTRIES || cacheBytes + result.gzip.length > MAX_CACHE_BYTES) {
          const first = cache.keys().next().value;
          cacheBytes -= cache.get(first).gzip.length; cache.delete(first);
        }
        cache.set(key, result); cacheBytes += result.gzip.length;
      }
      return result;
    });
    pending.set(key, work);
    try { return await work; }
    finally { pending.delete(key); }
  }

  function available(matchId, round) {
    if (!filename) return null;
    let db;
    try {
      db = new Database(filename, { readonly: true, fileMustExist: true });
      if (db.pragma("application_id", { simple: true }) !== 1195656268 ||
          db.pragma("user_version", { simple: true }) !== 1) return null;
      return db.prepare(`SELECT r.map FROM detail_rounds r JOIN detail_packages p ON p.round_id=r.id
        WHERE r.match_id=? AND r.round_number=? AND p.format='game-details-pilot-v1'
        AND p.encoding='json+gzip' AND length(p.payload)>0 AND length(p.payload)<=?
        ORDER BY r.id DESC LIMIT 1`).get(matchId, round, MAX_STORED_BYTES) || null;
    } catch (error) {
      if (error.code === "SQLITE_CANTOPEN" || error.code === "ENOENT") return null;
      throw error;
    } finally { db?.close(); }
  }

  return { read, available };
}

module.exports = { createGameDetailsReader };
