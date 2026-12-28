"use strict";
require("dotenv").config({ path: require("path").resolve(__dirname, "../.env"), quiet: true });
const fs = require("fs");
const path = require("path");
const { config } = require("../src/hltv/config");
const { Registry } = require("../src/hltv/registry");
const { ingestPending, capacityCheck } = require("../src/hltv/worker");
const { ingestStaged } = require("../src/hltv/staging");
const { upstreamConfig, runPending } = require("../src/hltv/upstream");
const background = require("../src/lib/background");
async function watchQueue(registry, cfg, options) {
  const roots = [path.join(registry.storage.root, "incoming")];
  if (cfg.stagingRoot) roots.push(path.join(cfg.stagingRoot, "incoming"));
  if (options.enabled) roots.push(options.logsRoot);
  const watchers = new Map();
  let retryAnalysisAt = 0, paused = false;
  let wake, stopping = false, dirty = true, nextMaintenance = 0;
  const notify = () => { dirty = true; wake?.(); };
  const stop = () => { stopping = true; notify(); };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
  try {
    while (!stopping) {
      for (const root of roots) {
        if (watchers.has(root)) continue;
        try {
          const watcher = fs.watch(root, { recursive: true }, notify);
          watchers.set(root, watcher);
          watcher.on("error", () => { watcher.close(); watchers.delete(root); });
        } catch {
          // The periodic scan also covers missing directories and dropped events.
        }
      }
      dirty = false;
      const active = background.live();
      if (active !== paused) {
        paused = active;
        console.info("[HLTV worker]", active ? "live pickup; waiting" : "pickup ended; resuming queue");
      }
      const release = active ? null : background.acquire();
      if (release) {
        try {
          const ingestion = ingestPending(registry);
          ingestStaged(registry, cfg);
          if (ingestion.registered || ingestion.failed) console.log(JSON.stringify({ ingestion }));
          // Keep ingesting new demos while analysis waits for RAM.
          const upstream = Date.now() < retryAnalysisAt ? {} : await runPending(registry, options);
          if (upstream.reason === "memory_deferred") {
            retryAnalysisAt = Date.now() + 60000;
            console.warn(JSON.stringify({ upstream, retry_seconds: 60 }));
          }
          if (upstream.processed) console.log(JSON.stringify({ upstream }));
          if (stopping || dirty || upstream.skipped || upstream.reason === "live_pickup") continue;
          if (upstream.processed) {
            // Give pending website work a chance between consecutive recordings.
            retryAnalysisAt = Date.now() + 10000;
          }
          if (!stopping && Date.now() >= nextMaintenance) {
            nextMaintenance = Date.now() + 300000;
            console.log(JSON.stringify({ storage: capacityCheck(registry),
              cleanup: registry.cleanup({ enabled: cfg.cleanupEnabled, dryRun: cfg.dryRun, shouldStop: background.live }) }));
          }
        } finally { release(); }
      }
      await new Promise(resolve => {
        const timer = setTimeout(resolve, 5000);
        wake = () => { clearTimeout(timer); resolve(); };
      });
      wake = undefined;
    }
  } finally {
    for (const watcher of watchers.values()) watcher.close();
    process.removeListener("SIGTERM", stop);
    process.removeListener("SIGINT", stop);
  }
}
async function main() {
background.lowPriority();
const cfg = config();
if (!cfg.enabled) { console.log("HLTV registry disabled; no work performed"); return; }
if (cfg.stagingRoot && fs.statSync(cfg.stagingRoot).dev === fs.statSync(cfg.root).dev) {
  throw new Error("HLTV staging and archive must be on separate mounted filesystems");
}
const watching = process.argv.includes("--watch") && !process.argv.includes("--run") && !process.argv.includes("--manifest");
const release = watching ? null : background.acquire();
if (!watching && !release) {
  console.warn("[HLTV worker] busy or live pickup; retry when idle");
  process.exitCode = 75;
  return;
}
const registry = new Registry(cfg);
try {
  const arg = name => { const i = process.argv.indexOf(name); return i < 0 ? null : process.argv[i + 1]; };
  const manifest = arg("--manifest");
  const runId = arg("--run");
  if (process.argv.includes("--run") && (!runId || !/^[a-f0-9-]{36}$/.test(runId) || manifest)) throw new Error("Usage: hltv-worker.js --run RUN_UUID (cannot combine with --manifest)");
  if (runId) {
    // Targeted verification does not ingest other matches or run global cleanup.
    console.log(JSON.stringify({upstream:await runPending(registry,{...upstreamConfig(),runId})}));
    return;
  }
  if (manifest) {
    const input = JSON.parse(fs.readFileSync(manifest, "utf8"));
    // Local-only backfill: input references already-owned files, never fetches bytes.
    if (process.argv.includes("--apply")) console.log(JSON.stringify(registry.ingest(input).map(d => ({ id: d.id, match_id: d.match_id }))));
    else {
      for (const demo of input.demos) registry.storage.inspect(demo.storage_key);
      console.log(JSON.stringify({ dry_run: true, demos: input.demos.length, match_id: input.match_id }));
    }
  } else if (process.argv.includes("--watch")) {
    await watchQueue(registry, cfg, upstreamConfig());
  } else {
    ingestStaged(registry, cfg);
    const ingestion = ingestPending(registry), upstream = await runPending(registry, upstreamConfig());
    console.log(JSON.stringify({ ingestion, upstream, storage: capacityCheck(registry),
      cleanup: registry.cleanup({ enabled: cfg.cleanupEnabled, dryRun: cfg.dryRun }) }));
  }
} finally { registry.close(); release?.(); }
}
main().catch(error => { console.error("[HLTV worker]", error.message); process.exitCode = 1; });
