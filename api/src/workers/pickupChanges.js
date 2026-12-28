"use strict";

const { parentPort, workerData } = require("node:worker_threads");
require("../lib/background").lowPriority();
const Database = require("better-sqlite3");
const db = new Database(workerData, { readonly: true, fileMustExist: true, timeout: 500 });

// data_version is connection-local. Only rescan after another connection commits.
// Ignore traffic logging, queue churn and retries of unavailable MVPs.
const version = db.prepare("PRAGMA data_version").pluck();
const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").pluck().all());
const fields = new Set(db.pragma("table_info(matches)").map(row => row.name));
const queries = [
  "SELECT COUNT(*),MAX(created_at),SUM(processed_at),SUM(score_blue),SUM(score_red)" +
    (fields.has("nn_mvp_computed_at") ? ",SUM(CASE WHEN nn_mvp_status='available' THEN nn_mvp_computed_at ELSE 0 END)" : "") +
    " FROM matches WHERE status='completed' AND match_type='pickup'",
  "SELECT COUNT(*), MAX(ts) FROM rating_changes"
];
for (const table of ["match_stat_imports", "tfcstats_imports", "pickup_kill_rounds",
  "pickup_flag_death_rounds", "pickup_flag_carry_rounds"]) {
  if (!tables.has(table)) continue;
  const column = table.endsWith("_rounds") ? "processed_at" : "imported_at";
  queries.push("SELECT COUNT(*), MAX(" + column + "), SUM(" + column + ") FROM " + table +
    (table === "match_stat_imports" ? " WHERE status='ok'" : ""));
}
const reads = queries.map(sql => db.prepare(sql).raw());
const snapshot = db.transaction(() => JSON.stringify(reads.map(read => read.get())));
let previous, seen;
function check() {
  try {
    const next = version.get();
    if (next === seen) return;
    const state = snapshot();
    if (previous === undefined) parentPort.postMessage("ready");
    else if (previous !== state) parentPort.postMessage("changed");
    previous = state;
    seen = next;
  } catch (error) {
    if (error.code !== "SQLITE_BUSY") throw error;
  }
}
check();
setInterval(check, 1000);
