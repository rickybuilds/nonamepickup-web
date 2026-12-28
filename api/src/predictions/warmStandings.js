"use strict";

const { workerData, parentPort } = require("node:worker_threads");
const Database = require("better-sqlite3");
const db = new Database(workerData, { readonly: true, fileMustExist: true });
const repository = require("./repository").createPredictionRepository(db);
const background = require("../lib/background");
background.lowPriority();
let version, rows;
function refresh() {
  const next = db.pragma("data_version", { simple: true });
  if (next !== version) {
    const release = background.acquire();
    if (!release) return;
    try {
      rows = repository.publicRows();
      version = next;
    } finally { release(); }
  }
  parentPort.postMessage({ rows, updatedAt: Date.now() });
}
refresh();
parentPort.on("message", refresh);
setInterval(refresh, 10000);
