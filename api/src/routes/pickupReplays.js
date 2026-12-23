"use strict";

const express = require("express");
const { PickupError } = require("../pickup/errors");
const { parseViewerIdentity } = require("../pickup/viewer");
const fs = require("node:fs");
const { createGunzip } = require("node:zlib");
const { pipeline } = require("node:stream/promises");
const { Readable } = require("node:stream");
const { playbackPath, VERSION } = require("../pickup/tacticalPlayback");
const { createGameDetailsReader } = require("../pickup/gameDetailsReader");

function closeAfterResponse(req, res) {
  res.set("Connection", "close");
  req.resume();
}

function logIngestionFailure(logger, error, httpStatus, metadata) {
  const fields = {
    event: "pickup_replay_ingestion_failed",
    errorCode: error.code || "ingestion_failed",
    httpStatus,
    sha256: error.sha256 || metadata?.sha256 || null,
    byteSize: error.byteSize || metadata?.contentLength || null,
    quarantine: error.quarantined
      ? (error.quarantineCreated ? "created" : "deduplicated")
      : "none",
    retryable: error.retryable !== false
  };
  if (httpStatus >= 500) {
    const cause = error.cause || error;
    const identifier = value => typeof value === "string" && /^[A-Za-z0-9_]{1,80}$/.test(value) ? value : null;
    // Driver messages can include SQL values. Keep only diagnostic identifiers
    // and source frames, without exception messages, SQL or request headers.
    fields.stage = identifier(error.ingestionStage);
    fields.causeName = identifier(cause.name);
    fields.causeCode = identifier(cause.code);
    fields.causeErrno = Number.isSafeInteger(cause.errno) ? cause.errno : null;
    fields.causeSqlState = identifier(cause.sqlState);
    fields.sourceFrames = typeof cause.stack === "string"
      ? cause.stack.split("\n").slice(1).flatMap(line => {
        const location = /(?:^|[/( ])((?:src|node_modules)\/[A-Za-z0-9_@./-]+:\d+:\d+)\)?$/.exec(line.trim());
        return location ? [location[1]] : [];
      }).slice(0, 4)
      : [];
  }
  logger.error?.(JSON.stringify(fields));
}

function createPickupReplaysRouter({ ingestion, logger = console }) {
  const router = express.Router();

  router.post("/pickup-replays", async (req, res) => {
    if (!ingestion.authenticated(req.get("authorization"))) {
      closeAfterResponse(req, res);
      return res.status(401).json({ ok: false, error: "unauthorized" });
    }

    let metadata;
    try {
      metadata = ingestion.metadata(req.headers);
    } catch (error) {
      closeAfterResponse(req, res);
      const status = error instanceof PickupError ? error.status : 400;
      const code = error instanceof PickupError ? error.code : "invalid_request";
      return res.status(status).json({ ok: false, error: code });
    }

    try {
      const result = await ingestion.ingest(req, metadata);
      return res.status(result.created ? 201 : 200).json({
        ok: true,
        artifactId: result.artifactId,
        matchId: result.matchId,
        round: result.round,
        status: result.status,
        sha256: result.sha256,
        byteSize: result.byteSize,
        storageKey: result.storageKey
      });
    } catch (error) {
      if (req.aborted || res.headersSent || res.destroyed) return;
      const expected = error instanceof PickupError;
      const terminalQuarantine = expected && error.quarantined && error.retryable === false;
      const responseStatus = terminalQuarantine ? 202 : (expected ? error.status : 500);
      logIngestionFailure(logger, error, responseStatus, metadata);
      if (error.code === "upload_too_large" || error.code === "upload_stream_error") {
        closeAfterResponse(req, res);
      }
      return res.status(responseStatus).json({
        ok: false,
        ...(terminalQuarantine ? {
          quarantined: true,
          retryable: false
        } : {}),
        error: expected ? error.code : "ingestion_failed",
        ...(terminalQuarantine ? { sha256: error.sha256 } : {})
      });
    }
  });

  return router;
}

function createPickupReplayViewerRouter({ viewer, gameDetailsDb, legacyFilesEnabled = true, logger = console }) {
  const router = express.Router();
  const details = createGameDetailsReader(gameDetailsDb, { disk: process.env.API_V3_READS !== "0" });

  router.get("/pickup-replays/viewer/:matchId/:round/availability", async (req, res) => {
    res.set("Cache-Control", "private, no-cache");
    try {
      const identity = parseViewerIdentity(req.params.matchId, req.params.round);
      let stored;
      try { stored = details.available(identity.matchId, identity.round); }
      catch { /* Prepared playback remains a supported fallback. */ }
      if (stored) return res.json({ available: true, map: stored.map, round: identity.round });
      if (!viewer) return res.json({ available: false });
      const artifact = await viewer.artifact(identity.matchId, identity.round);
      if (artifact.status !== "complete") return res.json({ available: false });
      await fs.promises.access(playbackPath(viewer.storage.root, artifact.sha256), fs.constants.R_OK);
      res.json({ available: true, map: artifact.map, round: identity.round });
    } catch (error) {
      if (error.code === "ENOENT" || error instanceof PickupError && error.status === 404) return res.json({ available: false });
      res.status(error instanceof PickupError ? error.status : 500).json({ available: false });
    }
  });

  router.get("/pickup-replays/viewer/:matchId/:round/tactical", async (req, res) => {
    try {
      const identity = parseViewerIdentity(req.params.matchId, req.params.round);
      let imported;
      try {
        imported = await details.read(identity.matchId, identity.round);
      } catch (error) {
        if (!viewer) throw error;
        logger.warn?.("[pickup replay viewer] game_details_read_failed; using prepared-file fallback", {
          matchId: identity.matchId, round: identity.round, code: error.code || "invalid_package"
        });
      }
      if (imported) {
        res.type("application/json");
        res.set("Cache-Control", "private, no-cache");
        res.set("ETag", imported.etag);
        res.set("X-Tactical-Source", "game-details-db");
        res.vary("Accept-Encoding");
        if (req.fresh) return res.status(304).end();
        if (req.acceptsEncodings("gzip")) {
          res.set("Content-Encoding", "gzip");
          res.set("Content-Length", String(imported.gzip.length));
          res.end(imported.gzip);
        } else await pipeline(Readable.from([imported.gzip]), createGunzip(), res);
        return;
      }
      if (!viewer) return res.status(404).json({ ok:false, error:"tactical_not_prepared" });
      const artifact = await viewer.artifact(identity.matchId, identity.round);
      const file = playbackPath(viewer.storage.root, artifact.sha256);
      await fs.promises.access(file, fs.constants.R_OK);
      res.type("application/json");
      res.set("Cache-Control", "private, no-cache");
      res.set("ETag", `"tactical-v${VERSION}-${artifact.sha256}"`);
      res.set("X-Tactical-Source", "prepared-file");
      res.vary("Accept-Encoding");
      if (req.fresh) return res.status(304).end();
      if (req.acceptsEncodings("gzip")) {
        res.set("Content-Encoding", "gzip");
        await pipeline(fs.createReadStream(file), res);
      } else await pipeline(fs.createReadStream(file), createGunzip(), res);
    } catch (error) {
      if (res.headersSent || res.destroyed) return res.destroy();
      const missing = error.code === "ENOENT";
      res.status(missing ? 404 : error instanceof PickupError ? error.status : 500)
        .json({ ok: false, error: missing ? "tactical_not_prepared" : "tactical_load_failed" });
    }
  });

  router.get("/pickup-replays/viewer/:matchId/:round", async (req, res) => {
    if (!viewer) return res.status(410).json({ ok:false, error:"legacy_replay_retired", playbackUrl:"/round-playback.html" });
    try {
      const identity = parseViewerIdentity(req.params.matchId, req.params.round);
      res.json(await viewer.metadata(identity.matchId, identity.round));
    } catch (error) {
      const expected = error instanceof PickupError;
      if (!expected || error.status >= 500) logger.error?.("[pickup replay viewer] metadata_failed");
      res.status(expected ? error.status : 500).json({
        ok: false,
        error: expected ? error.code : "replay_load_failed"
      });
    }
  });

  router.get("/pickup-replays/viewer/:matchId/:round/files/:fileName", async (req, res) => {
    if (!legacyFilesEnabled || !viewer) return res.status(410).json({ ok: false, error: "legacy_replay_retired", playbackUrl: "/round-playback.html" });
    try {
      const identity = parseViewerIdentity(req.params.matchId, req.params.round);
      await viewer.streamFile(identity.matchId, identity.round, req.params.fileName, res);
    } catch (error) {
      if (res.headersSent || res.destroyed) return res.destroy();
      const expected = error instanceof PickupError;
      if (!expected || error.status >= 500) logger.error?.("[pickup replay viewer] file_failed");
      res.status(expected ? error.status : 500).json({
        ok: false,
        error: expected ? error.code : "replay_file_failed"
      });
    }
  });

  return router;
}

module.exports = { createPickupReplaysRouter, createPickupReplayViewerRouter };
