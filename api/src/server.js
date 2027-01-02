//src/server.js
"use strict";

const fs = require("fs");
const http = require("http");
const config = require("./config");
const { cached, cachedFor } = require("./helpers/cache");
const {
  positiveInt,
  nonNegativeInt,
  cleanString,
  parseIdList
} = require("./helpers/values");
const { safePublicUrl } = require("./helpers/urls");
const { sendError, logRouteError } = require("./helpers/http");
const { matchColumns, serializeMatch } = require("./serializers/match");
const { createStatements } = require("./db/statements");
const { createMatchPlayerLoader } = require("./db/matchPlayers");
const { createDatabase } = require("./db");
const { createApp } = require("./app");
const { getPickupPool, closePickupPool } = require("./db/pickupMariadb");
const { PickupRepository } = require("./pickup/repository");
const { PickupStorage } = require("./pickup/storage");
const { PickupIngestion } = require("./pickup/ingestion");
const { StagedPickupIngestion } = require("./pickup/stagedIngestion");
const { createFlagDeathStore } = require("./pickup/flagDeathStore");
const { createKillLocationStore } = require("./pickup/killLocationStore");
const { createFlagCarryStore } = require("./pickup/flagCarryStore");
const { PickupReplayViewer } = require("./pickup/viewer");
const { PickupLiveService } = require("./pickup/live");
const { syncPendingNnMvps, activateClassMvp } = require("./lib/nnMvpStore");

config.validatePickupConfiguration();

const db = createDatabase(config.ELO_DB, config.ANALYTICS_RETENTION_DAYS);
console.log("[nn-mvp] v3 starts at", new Date(activateClassMvp(db) * 1000).toISOString());

const loadMatchPlayers = createMatchPlayerLoader(db);

const statements = createStatements(db, matchColumns);
const pickupStorage = new PickupStorage(config.PICKUP_STORAGE_PATH, { publicRoot: config.PUBLIC_DIR });
const pickupOptions = {
  config: {
    uploadToken: config.PICKUP_UPLOAD_TOKEN,
    maxUploadBytes: config.PICKUP_MAX_UPLOAD_BYTES,
    maxExtractedBytes: config.PICKUP_MAX_EXTRACTED_BYTES,
    maxArchiveFiles: config.PICKUP_MAX_ARCHIVE_FILES,
    zstdCommand: config.PICKUP_ZSTD_COMMAND
  },
  storage: pickupStorage
};
const pickupIngestion = config.PICKUP_GAME_DETAILS_INTAKE_ENABLED
  ? new StagedPickupIngestion({ ...pickupOptions, queuePath:config.GAME_DETAILS_QUEUE_DB })
  : new PickupIngestion({
    ...pickupOptions,
    repository: new PickupRepository(getPickupPool(config)),
    flagCarryStore: createFlagCarryStore(db),
    flagDeathStore: createFlagDeathStore(db),
    killLocationStore: createKillLocationStore(db)
  });
const pickupReplayViewer = config.PICKUP_GAME_DETAILS_INTAKE_ENABLED ? null : new PickupReplayViewer({
  pool: getPickupPool(config),
  storage: pickupStorage
});
const pickupLive = new PickupLiveService({
  uploadToken: config.PICKUP_UPLOAD_TOKEN,
  dataDir: config.DATA_DIR,
  fsPromises: fs.promises,
  bufferSeconds: config.PICKUP_LIVE_BUFFER_SECONDS,
  staleSeconds: config.PICKUP_LIVE_STALE_SECONDS,
  maxBatchBytes: config.PICKUP_LIVE_MAX_BATCH_BYTES
});

const pageSnapshots = process.env.API_PAGE_SNAPSHOTS === "0" || db.memory
  ? null : require("./lib/pageSnapshots").startPageSnapshots(db);
const app = createApp({
  pageSnapshots,
  db,
  fs,
  config,
  helpers: {
    cached,
    cachedFor,
    positiveInt,
    nonNegativeInt,
    cleanString,
    parseIdList,
    safePublicUrl,
    sendError,
    logRouteError
  },
  serializers: {
    matchColumns,
    serializeMatch
  },
  loadMatchPlayers,
  statements,
  pickupIngestion,
  pickupReplayViewer,
  pickupLive
});

// Restore validated disk snapshots before accepting requests. On an empty
// cache, let the existing single-child queue keep building in the background
// rather than holding unrelated routes offline for a full report rebuild.
const server = http.createServer(app);
async function startApi() {
  if (!db.memory) {
    const reports = require("./lib/reportCache").reportsFor(db);
    const ready = Promise.all([["analytics", 5], ["defense", "default"]].map(async ([kind, variant]) => {
      try {
        const report = await reports.get(kind, variant);
        console.log("[startup-report]", kind, report.status);
      } catch (error) {
        console.warn("[startup-report]", kind, error.message);
      }
    }));
    let timer;
    await Promise.race([
      Promise.all([ready, pageSnapshots?.ready]),
      new Promise(resolve => { timer = setTimeout(resolve, 1000); })
    ]);
    clearTimeout(timer);
    if (pageSnapshots) {
      try { await app.locals.prepareMatches(); }
      catch (error) { console.warn("[startup-matches]", error.message); }
    }
  }
  if (shuttingDown) return;
  server.listen(config.PORT, "0.0.0.0", () => {
    console.log("API running on http://0.0.0.0:" + config.PORT + "/");
    app.locals.speedrunFeeds?.start();
    setTimeout(warmAnalytics, 250).unref();
  });
}

function warmLocalApi(path) {
  return new Promise(resolve => {
    const start = Date.now();

    const req = http.get({
      hostname: "127.0.0.1",
      port: config.PORT,
      path,
      timeout: 10000
    }, res => {
      res.resume();

      resolve({
        ok: res.statusCode >= 200 && res.statusCode < 500,
        ms: Date.now() - start
      });
    });

    req.on("error", () => {
      resolve({ ok: false, ms: null });
    });

    req.on("timeout", () => {
      req.destroy();
      resolve({ ok: false, ms: null });
    });
  });
}

let analyticsWarmInFlight = false;

async function warmAnalytics() {
  if (analyticsWarmInFlight) return;
  analyticsWarmInFlight = true;

  try {
    await warmLocalApi("/api/speedruns/health");
  } finally {
    analyticsWarmInFlight = false;
  }
}

if (config.ANALYTICS_WARM_INTERVAL_MS > 0) {
  setInterval(() => {
    void warmAnalytics();
  }, config.ANALYTICS_WARM_INTERVAL_MS).unref();
}

let nnMvpSyncInFlight = false;
function syncNnMvps() {
  if (nnMvpSyncInFlight) return;
  nnMvpSyncInFlight = true;
  try {
    const summary = syncPendingNnMvps(db, { limit: 100 });
    if (summary.processed || summary.failed) {
      console.log(`[nn-mvp] processed=${summary.processed} changed=${summary.changed} unavailable=${summary.unavailable} failed=${summary.failed}`);
    }
  } catch (error) {
    console.error("[nn-mvp] synchronization failed:", error.message);
  } finally {
    nnMvpSyncInFlight = false;
  }
}

const nnMvpStartupTimer = config.NN_MVP_SYNC_INTERVAL_MS > 0
  ? setTimeout(syncNnMvps, Math.min(10000, config.NN_MVP_SYNC_INTERVAL_MS / 2))
  : null;
nnMvpStartupTimer?.unref();
const nnMvpSyncTimer = nnMvpStartupTimer
  ? setInterval(syncNnMvps, config.NN_MVP_SYNC_INTERVAL_MS)
  : null;
nnMvpSyncTimer?.unref();

if (!db.memory) {
  try {
    app.locals.roundCache = require("./lib/roundCache").startRoundCache(db,
      () => app.locals.pickupUpdates?.publishRatings());
  } catch (error) {
    console.warn("[round-cache] falling back to on-demand ratings", error.message);
  }
}

if (!db.memory && process.env.API_PICKUP_UPDATES !== "0") {
  const reports = require("./lib/reportCache").reportsFor(db);
  const updates = require("./lib/pickupUpdates").pickupUpdates(db.name, () => {
    require("./helpers/cache").invalidateCache();
    app.locals.invalidatePickupRoutes();
    app.locals.roundCache?.refresh();
    pageSnapshots?.invalidate();
    app.locals.refreshV3Reads?.();
    app.locals.refreshPredictions?.();
    db.refreshPickupAudit?.();
    if (nnMvpStartupTimer) setImmediate(() => { if (!shuttingDown) syncNnMvps(); });
    reports.refreshPickup(() => updates.publish(true))
      .catch(error => console.warn("[pickup-reports]", error.message));
  });
  db.onPickupAudit = () => {
    require("./helpers/cache").invalidateCache();
    updates.publish();
  };
  app.locals.pickupUpdates = updates;
  // Local PM2 diagnostic only. Notify browsers without running pickup processing.
  if (process.send) {
    process.on("message", packet => {
      if (packet?.type !== "process:msg" || packet.topic !== "noname:simulate-pickup") return;
      updates.publish();
      console.log("[pickup-refresh] simulated browser notification");
    });
  }
}

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[shutdown] ${signal}`);
  if (nnMvpStartupTimer) clearTimeout(nnMvpStartupTimer);
  if (nnMvpSyncTimer) clearInterval(nnMvpSyncTimer);

  const forceTimer = setTimeout(() => process.exit(1), 10_000);
  forceTimer.unref();

  app.locals.pickupUpdates?.close();
  app.locals.roundCache?.close();
  app.locals.speedrunFeeds?.close();
  app.locals.closeV3Reads?.();
  server.close(async () => {
    try {
      app.locals.closePredictions?.();
      app.locals.closeHltv?.();
      pickupLive.close();
      await pageSnapshots?.close();
      db.close();
      await closePickupPool();
    } finally {
      clearTimeout(forceTimer);
      process.exit(0);
    }
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

void startApi();
module.exports = { app, server };
