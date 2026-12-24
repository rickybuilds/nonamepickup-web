"use strict";

const express = require("express");
const { createLeaderboardHandler } = require("./routes/leaderboard");
const compression = require("compression");
const { registerRoutes } = require("./routes");
const { securityHeaders } = require("./middleware/securityHeaders");
const { createCorsMiddleware } = require("./middleware/cors");
const { registerStaticFiles } = require("./middleware/staticFiles");
const { registerRateLimit } = require("./middleware/rateLimit");
const { createAnalyticsMiddleware } = require("./middleware/analytics");
const { registerErrorHandlers } = require("./middleware/errors");
const { checkSpeedrunDatabase } = require("./db/mariadb");
const { createPickupReplaysRouter, createPickupReplayViewerRouter } = require("./routes/pickupReplays");
const { createFlagDeathRouter } = require("./routes/flagDeaths");
const { createPickupFlagCarryRouter } = require("./routes/pickupFlagCarry");
const { createPickupLiveIngestRouter, createPickupLiveViewerRouter } = require("./routes/pickupLive");

function createApp({
  db,
  fs,
  config,
  helpers,
  serializers,
  loadMatchPlayers,
  statements,
  pickupIngestion,
  pickupReplayViewer,
  pickupLive,
  pageSnapshots
}) {
  const {
    PUBLIC_DIR,
    DATA_DIR,
    SUPPORTERS_FILE,
    QUEUE_FILE,
    KICKED_FILE,
    MUTED_LOGS_FILE,
    SPELLING_LISTS_FILE,
    SPELLING_SCORES_FILE,
    SPELLING_ADMIN_USER,
    SPELLING_ADMIN_PASSWORD,
    TRUST_PROXY,
    CORS_ORIGIN,
    API_RATE_LIMIT,
    MAX_MATCH_LIMIT,
    MAX_PLAYER_MATCH_LIMIT,
    ANALYTICS_SALT
  } = config;
  const {
    cached,
    cachedFor,
    positiveInt,
    nonNegativeInt,
    cleanString,
    parseIdList,
    safePublicUrl,
    sendError,
    logRouteError
  } = helpers;
  const { matchColumns, serializeMatch } = serializers;
  const {
    analyticsInsertStmt,
    statsSummaryStmt,
    compareProfileStmt,
    compareMatchesStmt
  } = statements;

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", TRUST_PROXY);
  app.use("/api", require("./middleware/apiTiming").apiTiming);
  app.use("/api/speedruns/replay", compression({ threshold: 0 }));

  app.use(securityHeaders);

  // Authenticated game-server traffic is validated by the live service before
  // its bounded JSON parser runs. Mount it ahead of public per-IP rate limits
  // so multiple live matches behind one server address cannot starve each other.
  if (pickupLive) app.use("/api", createPickupLiveIngestRouter({ live: pickupLive }));

  registerRateLimit(app, {
    apiRateLimit: API_RATE_LIMIT,
    sendError
  });

  // CORS
  app.use(createCorsMiddleware(CORS_ORIGIN));

  app.get("/api/pickup-updates", (req, res) => {
    if (!app.locals.pickupUpdates) return res.sendStatus(503);
    app.locals.pickupUpdates.serve(req, res);
  });

  if (config.ELO_DB && db.name) {
    const prepared = require("./lib/v3Reads").startV3Reads(db);
    if (prepared) {
      app.use("/api", prepared.serve);
      app.locals.closeV3Reads = prepared.close;
      app.locals.refreshV3Reads = prepared.invalidate;
    }
  }

  app.use("/api/miami-ping", require("./routes/miamiPing").createMiamiPingRouter(db));

  // Private HLTV subsystem is entirely opt-in and independent of pickup replay.
  if (process.env.HLTV_REGISTRY_ENABLED === "true") {
    const { config: hltvConfig } = require("./hltv/config");
    const { Registry } = require("./hltv/registry");
    const { createRouter } = require("./hltv/router");
    const registry = new Registry({ ...hltvConfig(), publicRoot: PUBLIC_DIR });
    app.use("/api/admin/hltv", createRouter({ registry }));
    app.get("/admin/hltv-review", (req, res) => {
      const html = require("fs").readFileSync(require("path").join(__dirname, "hltv/review.html"), "utf8");
      const script = /<script>([\s\S]*?)<\/script>/.exec(html)[1];
      const hash = require("crypto").createHash("sha256").update(script).digest("base64");
      res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow, noarchive",
        "X-Frame-Options": "DENY", "Content-Security-Policy": `default-src 'none'; script-src 'self' 'sha256-${hash}'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' https://tfcmaps.net; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'` });
      res.sendFile(require("path").join(__dirname, "hltv/review.html"));
    });
    app.locals.closeHltv = () => registry.close();
  } else {
    app.use(["/api/admin/hltv", "/admin/hltv-review"], (req, res) => res.sendStatus(404));
  }

  // Live prediction standings read the existing configured ELO database.
  // Keep existing rate limits and omit prediction API traffic from analytics.
  if (process.env.PREDICTIONS_WEB_MODE !== "off") {
    const { predictionRuntime } = require("./predictions/runtime");
    const predictions = predictionRuntime();
    app.use("/api/predictions", predictions.router);
    app.locals.closePredictions = predictions.close;
    app.locals.refreshPredictions = predictions.refresh;
  }

  // Website analytics logging
  app.use(createAnalyticsMiddleware({
    analyticsInsertStmt,
    analyticsSalt: ANALYTICS_SALT,
    cleanString
  }));

  app.use("/api", createPickupReplaysRouter({
    ingestion: pickupIngestion
  }));
  app.use("/api/pickup-replays/viewer", compression({ threshold: 1024 }));
  app.use("/api", createPickupReplayViewerRouter({
    viewer: pickupReplayViewer,
    gameDetailsDb: config.GAME_DETAILS_DB,
    legacyFilesEnabled: config.PICKUP_LEGACY_REPLAY_ENABLED && !config.PICKUP_GAME_DETAILS_INTAKE_ENABLED
  }));
  app.use("/api/wrapped", require("./routes/wrapped").wrapped({ db, directory: process.env.WRAPPED_DIR }));
  app.use("/api", createPickupFlagCarryRouter({ db }));
  app.use("/api", createFlagDeathRouter({ db }));
  if (pickupLive) {
    app.use("/api/pickup-live/viewer", compression({
      threshold: 1024,
      filter: (req, res) => !req.path.endsWith("/events") && compression.filter(req, res)
    }));
    app.use("/api", createPickupLiveViewerRouter({ live: pickupLive }));
  }

  app.use(express.json({ limit: "32kb" }));
  app.use(express.urlencoded({ extended: false, limit: "32kb" }));

  // static
  registerStaticFiles(app, PUBLIC_DIR);

  app.use(["/api/leaderboard", "/api/matches", "/api/stats/capture-ratings"], compression({ level: 1 }));
  if (pageSnapshots) {
    for (const path of ["home", "topplayers", "mapaverages", "leaderboard", "stats/capture-ratings", "stats/mostGamesAndTies",
      "stats/players", "stats/streaks", "stats/mvps", "stats/matchOutcomes"]) {
      app.get("/api/" + path, pageSnapshots.serve);
    }
  }

  const leaderboardHandler = createLeaderboardHandler({ db, positiveInt, nonNegativeInt, parseIdList, logRouteError, sendError });


  registerRoutes(app, {
    leaderboardHandler,
    db,
    fs,
    SUPPORTERS_FILE,
    sendError,
    logRouteError,
    positiveInt,
    nonNegativeInt,
    cachedFor,
    MAX_MATCH_LIMIT,
    cleanString,
    matchColumns,
    loadMatchPlayers,
    serializeMatch,
    MAX_PLAYER_MATCH_LIMIT,
    parseIdList,
    cached,
    statsSummaryStmt,
    QUEUE_FILE,
    KICKED_FILE,
    MUTED_LOGS_FILE,
    SPELLING_LISTS_FILE,
    SPELLING_SCORES_FILE,
    SPELLING_ADMIN_USER,
    SPELLING_ADMIN_PASSWORD,
    DATA_DIR,
    compareProfileStmt,
    compareMatchesStmt,
    safePublicUrl,
    checkSpeedrunDatabase
  });

  registerErrorHandlers(app, {
    sendError,
    logRouteError
  });

  return app;
}

module.exports = { createApp };
