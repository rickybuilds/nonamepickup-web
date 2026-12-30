"use strict";

const { Worker } = require("node:worker_threads");
const { randomUUID } = require("node:crypto");

// Clients only see opaque revisions, never player IDs or database contents.
function pickupUpdates(filename, onChange) {
  const clients = new Set();
  let revision = randomUUID(), reports = randomUUID(), ratings = randomUUID();
  let worker, retry, pending, closed = false, watching = false;
  function send(res) {
    if (res.destroyed || res.writableEnded) return clients.delete(res);
    if (!res.write("data: " + JSON.stringify({ revision, reports, ratings }) + "\n\n")) {
      clients.delete(res);
      res.end();
    }
  }
  function publish(reportOnly = false) {
    if (closed) return;
    if (reportOnly) reports = randomUUID();
    else revision = randomUUID();
    for (const res of clients) send(res);
  }
  function changed() {
    if (pending || closed) return;
    pending = setTimeout(() => {
      pending = null;
      try {
        onChange();
        publish();
        console.log("[pickup-refresh] committed change, notified", clients.size, "connections");
      }
      catch (error) { console.error("[pickup-refresh]", error.message); }
    }, 250);
  }
  function watch() {
    if (closed) return;
    worker = new Worker(require.resolve("../workers/pickupChanges"), { workerData: filename });
    worker.on("message", message => {
      if (message === "ready") {
        watching = true;
        if (retry) changed();
      } else changed();
    });
    worker.on("error", error => console.error("[pickup-watch]", error.message));
    worker.on("exit", () => {
      watching = false;
      if (!closed) retry = setTimeout(watch, 30000).unref();
    });
    worker.unref();
  }
  watch();
  const heartbeat = setInterval(() => { for (const res of clients) send(res); }, 20000).unref();
  return {
    publish,
    publishRatings() {
      ratings = randomUUID();
      for (const res of clients) send(res);
    },
    serve(req, res) {
      res.set("Cache-Control", "no-store, no-transform");
      if (req.query.poll === "1") return res.json({ watching, revision, reports, ratings });
      if (req.method !== "GET" || clients.size >= 1000 || closed) return res.sendStatus(503);
      res.set("X-Accel-Buffering", "no");
      res.set("Content-Type", "text/event-stream");
      res.on("close", () => clients.delete(res));
      clients.add(res);
      send(res);
    },
    close() {
      closed = true;
      clearInterval(heartbeat);
      clearTimeout(pending);
      clearTimeout(retry);
      worker?.terminate();
      for (const res of clients) res.end();
      clients.clear();
    }
  };
}

module.exports = { pickupUpdates };
