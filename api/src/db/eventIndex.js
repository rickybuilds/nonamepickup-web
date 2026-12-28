"use strict";

const { execFile } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");

// Only this API connection sees the views. Importers and raw history stay intact.
module.exports = function installEventIndex(db, filename, { once = false } = {}) {
  const tables = ["match_kill_events", "match_flag_events"];
  if (!tables.every(t => db.prepare("SELECT 1 FROM sqlite_master WHERE name=?").get(t))) return;
  const writers = tables.map(t => {
    db.exec(`CREATE TEMP TABLE skip_${t}(id INTEGER PRIMARY KEY, match_id TEXT NOT NULL);
      CREATE INDEX temp.by_match_${t} ON skip_${t}(match_id);
      CREATE TEMP VIEW ${t} AS SELECT e.* FROM main.${t} e
      WHERE NOT EXISTS (SELECT 1 FROM skip_${t} s WHERE s.id=e.id AND s.match_id=e.match_id)`);
    return {
      clear: db.prepare(`DELETE FROM skip_${t} WHERE match_id=?`),
      insert: db.prepare(`INSERT INTO skip_${t} VALUES (?,?)`)
    };
  });
  const install = db.transaction(({changes, updated}, full) => {
    if (full) for (const t of tables) db.exec(`DELETE FROM skip_${t}`);
    else for (const mid of updated) for (const w of writers) w.clear.run(mid);
    for (const [mid, groups] of Object.entries(changes)) {
      groups.forEach((ids, i) => { for (const id of ids) writers[i].insert.run(id, mid); });
    }
  });
  let high, busy = false, refreshed = 0;
  const clock = db.prepare("SELECT (SELECT max(id) FROM main.match_kill_events), (SELECT max(id) FROM main.match_flag_events)").raw();
  function apply(data, full) {
    if (!Array.isArray(data.high) || data.high.length !== 2 ||
        !data.high.every(Number.isSafeInteger) || (full && data.updated.length)) {
      throw new Error("Invalid event audit index");
    }
    install(data, full);
    high = data.high;
    if (full) refreshed = Date.now();
    console.info("Event audit", data.matches, data.totals);
  }
  // Preload an offline audit at cutover so the first request is already clean.
  const seed = process.env.EVENT_AUDIT_FILE || filename + ".event-audit.json";
  const offline = seed + ".prepared";
  const source = once && fs.existsSync(offline) &&
    (!fs.existsSync(seed) || fs.statSync(offline).mtimeMs > fs.statSync(seed).mtimeMs) ? offline : seed;
  if (fs.existsSync(source)) {
    apply(JSON.parse(fs.readFileSync(source, "utf8")), true);
    refreshed = fs.statSync(source).mtimeMs;
  }
  let finish, fail;
  const ready = once ? new Promise((resolve, reject) => { finish = resolve; fail = reject; }) : null;
  let requested = false;
  function refresh() {
    if (!db.open) return;
    if (busy) { requested = true; return; }
    const now = clock.get().map(n => n || 0);
    const full = !high || Date.now() - refreshed > 86400000 || now.some((v,i) => v < high[i]);
    if (!full && now.every((v,i) => v === high[i])) return finish?.();
    // A one-shot audit runs inside the already scheduled V3 builder.
    const background = require("../lib/background");
    const release = once ? () => {} : background.acquire();
    if (!release) return;
    busy = true;
    const args = [path.resolve(__dirname, "../../../scripts/event_audit.py"), filename];
    if (!full) args.push(...high.map(String));
    let child;
    try {
      child = execFile(process.platform === "win32" ? "python" : "python3", args,
        { maxBuffer: 16 * 1024 * 1024, windowsHide: true }, (err, stdout) => {
          release();
          busy = false;
          if (!db.open) return;
          try {
            if (err?.signal === "SIGTERM" && !once && background.live()) return;
            if (err) throw err;
            apply(JSON.parse(stdout), full);
            if (once && full) {
              try {
                const temp = offline + "." + process.pid + ".tmp";
                fs.writeFileSync(temp, stdout, { mode: 0o600 });
                fs.renameSync(temp, offline);
              } catch (error) { console.warn("Cannot save offline audit", error.message); }
            }
            finish?.();
            if (!once) db.onPickupAudit?.();
          } catch (error) {
            if (once) return fail(error);
            console.error("Event audit failed. Keeping previous exclusions.", error.message);
          } finally {
            if (requested) { requested = false; refresh(); }
          }
        });
    } catch (error) {
      busy = false;
      release();
      throw error;
    }
    if (!once) background.watch(child);
  }
  refresh();
  if (once) return ready;
  db.refreshPickupAudit = refresh;
  setInterval(refresh, 60000).unref();
};
