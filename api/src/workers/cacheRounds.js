"use strict";

const { parentPort, workerData } = require("node:worker_threads");
const Database = require("better-sqlite3");
const { compare } = require("./roundComparison");
const { audience, digest, openRoundStore } = require("../lib/roundCache");

require("../lib/background").lowPriority();
const source = workerData?.path ?? require("../config").ELO_DB;
const db = new Database(source, { readonly: true, fileMustExist: true, timeout: 1000 });
const store = workerData ? new Database(workerData.file, { fileMustExist: true, timeout: 1000 })
  : openRoundStore(db);
const current = store.prepare("SELECT revision FROM maps WHERE map=? AND audience=?").pluck();
const replace = store.prepare("INSERT OR REPLACE INTO maps VALUES (?,?,?,?)");
const clear = store.prepare("DELETE FROM profiles WHERE map=?");
const insert = store.prepare("INSERT INTO profiles VALUES (?,?,?)");
// Readers see either the previous complete map or its replacement, including profiles.
const publish = store.transaction((map, key, revision, { body, profiles }) => {
  replace.run(map, key, revision, body);
  clear.run(map);
  for (const [player, history] of profiles) insert.run(map, player, history);
});

function refresh() {
  const key = audience(db);
  const maps = new Map((workerData?.requested ?? []).map(map => [map, []]));
  const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").pluck().all());
  const imports = tables.has("match_stat_imports");
  const tfc = tables.has("tfcstats_imports");
  const rows = db.prepare(`SELECT m.map_name,m.match_id,m.created_at,
      ${imports ? "s.status,s.imported_at" : "NULL,NULL"},${tfc ? "t.imported_at" : "NULL"},
      (SELECT count(*) FROM match_player_round_stats r WHERE r.match_id=m.match_id),
      (SELECT max(id) FROM match_kill_events k WHERE k.match_id=m.match_id AND k.round_num=1),
      (SELECT max(id) FROM match_kill_events k WHERE k.match_id=m.match_id AND k.round_num=2)
    FROM matches m
    ${imports ? "LEFT JOIN match_stat_imports s USING(match_id)" : ""}
    ${tfc ? "LEFT JOIN tfcstats_imports t USING(match_id)" : ""}
    WHERE m.status='completed' AND trim(m.map_name) NOT IN ('','(unknown)')
      AND EXISTS (SELECT 1 FROM match_player_classes c WHERE c.match_id=m.match_id)
    ORDER BY m.created_at DESC,m.match_id DESC`).raw();
  for (const [map, ...stamp] of rows.iterate()) {
    if (!maps.has(map)) maps.set(map, []);
    maps.get(map).push(stamp);
  }
  const start = Date.now();
  let failed = false;
  for (const [map, stamps] of maps) {
    if (!stamps.length) continue;
    const revision = digest(stamps);
    if (current.get(map, key) === revision) continue;
    // Yield the shared slot between batches during the initial backfill.
    if (Date.now() - start > 8000) return;
    try {
      publish(map, key, revision, compare(db, map));
      if (parentPort) parentPort.postMessage({ map });
      else console.info("[round-cache] prepared", map);
    } catch (error) {
      failed = true;
      console.warn("[round-cache]", map, error.message);
    }
  }
  if (!failed) parentPort?.postMessage("done");
}

try { db.transaction(refresh)(); }
finally { store.close(); db.close(); }
