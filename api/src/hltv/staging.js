"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { Storage } = require("./storage");

function sync(file) {
  const fd = fs.openSync(file, "r");
  try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}

function remove(file) {
  try { fs.unlinkSync(file); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
}

function publish(source, archive, key, reserve) {
  const demo = source.inspect(key);
  const directory = archive.resolve(path.posix.dirname(key), "");
  const destination = path.join(directory, path.posix.basename(key));
  try {
    archive.verify({ storage_key: key, size_bytes: demo.size, sha256: demo.sha256 });
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    if (archive.freeBytes() - demo.size < reserve) throw new Error("HLTV archive disk reserve reached");
    const suffix = ".hltv-upload-part";
    const temporary = destination + suffix;
    remove(temporary);
    try {
      fs.copyFileSync(demo.path, temporary, fs.constants.COPYFILE_EXCL);
      const copied = archive.inspect(key + suffix, suffix);
      if (copied.sha256 !== demo.sha256 || copied.size !== demo.size) throw new Error("HLTV archive checksum mismatch");
      sync(temporary);
      fs.renameSync(temporary, destination);
    } finally { remove(temporary); }
  }
  sync(destination);
  sync(directory);
}

function ingestStaged(registry, cfg) {
  if (!cfg.stagingRoot || !fs.existsSync(cfg.stagingRoot)) return;
  const staging = new Storage(cfg.stagingRoot, { ...cfg, readonly: true });
  const archive = registry.storage;
  if (fs.statSync(staging.root).dev === fs.statSync(archive.root).dev) {
    console.error("[HLTV staging] HDD mount unavailable or staging and archive share a filesystem");
    return;
  }
  if (!fs.existsSync(path.join(staging.root, "incoming"))) return;
  const root = staging.resolve("incoming", "");
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || !/^[A-Za-z0-9_-]{0,153}[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(entry.name)) continue;
    const directory = "incoming/" + entry.name;
    const marker = directory + "/ready.json";
    let digest;
    try {
      const ready = staging.resolve(marker, ".json");
      const stat = fs.lstatSync(ready);
      if (!stat.isFile() || stat.size > 65536) throw new Error("Invalid ready marker");
      const bytes = fs.readFileSync(ready);
      digest = crypto.createHash("sha256").update("staged:" + marker).update(bytes).digest("hex");
      const receipt = registry.db.prepare("SELECT status,next_attempt FROM hltv_manifests WHERE digest=?").get(digest);
      if (receipt?.next_attempt > Date.now()) continue;
      const manifest = JSON.parse(bytes);
      if (manifest.version !== 1 || !Array.isArray(manifest.demos) || !manifest.demos.length || manifest.demos.length > 100) throw new Error("Invalid staged manifest");
      const keys = [...new Set(manifest.demos.map(demo => demo.storage_key))];
      if (keys.some(key => typeof key !== "string" || path.posix.dirname(key) !== directory || !key.endsWith(".dem"))) throw new Error("Demo outside its staging batch");
      if (receipt?.status !== "complete") {
        fs.mkdirSync(path.join(archive.root, "incoming"), { recursive: true, mode: 0o700 });
        const incoming = archive.resolve("incoming", "");
        try { fs.mkdirSync(path.join(incoming, entry.name), { mode: 0o700 }); }
        catch (error) { if (error.code !== "EEXIST") throw error; }
        for (const key of keys) publish(staging, archive, key, cfg.minFreeBytes);
        sync(incoming);
        sync(archive.root);
        registry.db.transaction(() => {
          registry.ingest(manifest);
          registry.db.prepare("INSERT OR REPLACE INTO hltv_manifests(digest,storage_key,status) VALUES(?,?,'complete')").run(digest, marker);
        }).immediate();
        console.log("[HLTV staging] archived", entry.name, keys.length);
      }
      for (const key of keys) {
        try { remove(staging.resolve(key)); }
        catch (error) { if (error.code !== "ENOENT") throw error; }
      }
      remove(ready);
      try { fs.rmdirSync(path.dirname(ready)); }
      catch (error) { if (error.code !== "ENOTEMPTY" && error.code !== "ENOENT") throw error; }
    } catch (error) {
      if (!digest && error.code === "ENOENT") continue;
      if (digest) registry.db.prepare(
        "INSERT INTO hltv_manifests(digest,storage_key,status,attempts,next_attempt,error) VALUES(?,?,'failed',1,?,?) " +
        "ON CONFLICT(digest) DO UPDATE SET attempts=attempts+1,next_attempt=excluded.next_attempt,error=excluded.error WHERE status!='complete'"
      ).run(digest, marker, Date.now() + 300000, error.message);
      console.error("[HLTV staging] deferred", entry.name, error.code || error.message);
    }
  }
}

module.exports = { ingestStaged };
