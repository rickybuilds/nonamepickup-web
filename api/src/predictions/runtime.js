"use strict";

const { createPredictionsRouter } = require("./router");

function predictionRuntime(env = process.env) {
  // Live is the only supported production mode. Keep the API resilient to a
  // stale PM2/.env preview value; only an explicit off disables predictions.
  const mode = env.PREDICTIONS_WEB_MODE === "off" ? "off" : "live";
  let db, repository, retryAt = 0, failureCode = "predictions_database_unavailable";
  const unavailable = () => { const error = new Error(failureCode); error.code = failureCode; throw error; };
  function getRepository() {
    if (repository) return repository;
    if (Date.now() < retryAt) return unavailable();
    let stage = "database";
    try {
      if (mode !== "live") { stage = "configuration"; throw new Error("Invalid prediction mode"); }
      const Database = require("better-sqlite3");
      const { createPredictionRepository } = require("./repository");
      const file = env.ELO_DB || require("../config").ELO_DB;
      // Independent read-only connection. Never run bot constructors or migrations.
      db = new Database(file, { readonly: true, fileMustExist: true });
      stage = "schema";
      repository = createPredictionRepository(db);
      return repository;
    } catch {
      db?.close(); db = null;
      failureCode = stage === "schema" ? "predictions_schema_unavailable" :
        stage === "configuration" ? "predictions_configuration_unavailable" : "predictions_database_unavailable";
      retryAt = Date.now() + 30000;
      console.warn("[predictions] " + failureCode + "; retrying after 30 seconds");
      return unavailable();
    }
  }
  // Refresh public aggregates independently of HTTP traffic. A failed worker
  // or a missed refresh falls back to the original read-only repository.
  let worker, snapshot;
  if (mode === "live" && env.API_V3_READS !== "0") {
    try {
      const { Worker } = require("node:worker_threads");
      worker = new Worker(require.resolve("./warmStandings"), {
        workerData: env.ELO_DB || require("../config").ELO_DB
      });
      worker.on("message", value => { snapshot = value; });
      worker.on("error", err => console.warn("[standings]", err.message));
      worker.on("exit", () => { snapshot = null; });
      worker.unref();
    } catch (error) { console.warn("[standings]", error.message); }
  }
  function current() {
    if (!snapshot || Date.now() - snapshot.updatedAt >= 15000) return getRepository();
    const { rows, updatedAt } = snapshot;
    return { publicRows: () => rows, updatedAt };
  }
  return { router: createPredictionsRouter({ mode, getRepository: current }),
    refresh() { snapshot = null; worker?.postMessage("refresh"); },
    close() { worker?.terminate(); repository = null; db?.close(); db = null; } };
}

module.exports = { predictionRuntime };
