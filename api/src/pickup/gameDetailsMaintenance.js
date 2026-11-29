"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const Database = require("better-sqlite3");
const { createHash } = require("node:crypto");
const { gunzipSync } = require("node:zlib");
const { convertRound, hashFile } = require("./gameDetailsPilot");
const { validateArchive } = require("./archive");
const { pickupError } = require("./errors");
const { requireHeadroom } = require("./stagedIngestion");
const { createFlagCarryStore } = require("./flagCarryStore");
const { createFlagDeathStore } = require("./flagDeathStore");
const { createKillLocationStore } = require("./killLocationStore");

function verifyImportedRound(destination, job, revision = null) {
  const db = new Database(destination, { readonly: true, fileMustExist: true });
  let row;
  try {
    if (db.pragma("application_id", { simple: true }) !== 1195656268 || db.pragma("user_version", { simple: true }) !== 1) throw new Error("Invalid details database schema");
    db.transaction(() => {
      row = db.prepare(`SELECT r.id,r.revision,r.source_sha256,r.map,p.payload_sha256,length(p.payload) AS bytes
        FROM detail_rounds r JOIN detail_packages p ON p.round_id=r.id WHERE r.match_id=? AND r.round_number=?
        AND p.format='game-details-pilot-v1' AND p.encoding='json+gzip'
        ORDER BY r.id DESC LIMIT 1`).get(job.match_id, job.round_number);
      if (!row || row.source_sha256 !== job.source_sha256 || (revision && revision !== row.revision) || row.bytes < 1 || row.bytes > 64 * 1024 * 1024) throw new Error("Matching active details package is missing");
      row.payload = db.prepare("SELECT payload FROM detail_packages WHERE round_id=?").get(row.id).payload;
    })();
  } finally { db.close(); }
  if (createHash("sha256").update(row.payload).digest("hex") !== row.payload_sha256) throw new Error("Details package checksum mismatch");
  const data = JSON.parse(gunzipSync(row.payload, { maxOutputLength: 128 * 1024 * 1024 }));
  if (data.format !== "game-details-pilot-v1" || data.source?.sha256 !== job.source_sha256 || data.source?.manifest?.match_id !== job.match_id ||
      data.source.manifest.round !== job.round_number || data.source.manifest.schema_version !== job.schema_version ||
      data.source.manifest.complete !== true || data.source.manifest.write_error !== false ||
      data.playback?.matchId !== job.match_id || data.playback.round !== job.round_number ||
      data.playback.sha256 !== job.source_sha256 || data.playback.map !== row.map || data.playback.version !== 2 || data.playback.stride !== 10 ||
      !Array.isArray(data.playback.players) || !data.playback.players.length || !Array.isArray(data.playback.events)) {
    throw new Error("Details package identity/format mismatch");
  }
  const started = data.source.manifest.started_at_epoch, ended = data.source.manifest.ended_at_epoch;
  const recordedAt = Number.isSafeInteger(started) && started > 0 && Number.isSafeInteger(ended) &&
    ended >= started && ended <= Math.floor(Date.now() / 1000) ? ended : null;
  return { revision: row.revision, schema: data.source.manifest.schema_version, recordedAt };
}

async function runStagedImports({ queue, storage, config, limit, matchId, shouldStop }) {
  const now = Math.floor(Date.now() / 1000);
  const db = queue.db;
  const jobs = db.prepare(`SELECT * FROM game_detail_intake WHERE state IN ('pending','retry')
    AND next_attempt<=? AND (? IS NULL OR match_id=?) ORDER BY received_at,id LIMIT ?`).all(now,matchId,matchId,limit);
  const result = { imported:0, unchanged:0, failed:0, blocked:0 };
  for (const job of jobs) {
    if (shouldStop()) break;
    db.prepare("UPDATE game_detail_intake SET attempts=attempts+1 WHERE id=?").run(job.id);
    let extraction;
    try {
      const archive = storage.artifactPath(job.storage_key);
      const info = await fs.lstat(archive);
      if (!info.isFile() || info.size !== job.byte_size || await hashFile(archive) !== job.source_sha256) {
        throw pickupError(422,"staged_archive_checksum_mismatch");
      }
      // Never replace a verified recording for this round with a conflicting source.
      let details;
      try {
        details = new Database(config.GAME_DETAILS_DB,{readonly:true,fileMustExist:true});
        const current = details.prepare(`SELECT r.source_sha256 FROM detail_rounds r
          JOIN detail_packages p ON p.round_id=r.id WHERE r.match_id=? AND r.round_number=?
          AND p.format='game-details-pilot-v1' AND p.encoding='json+gzip' ORDER BY r.id DESC LIMIT 1`).get(job.match_id,job.round_number);
        if (current && current.source_sha256 !== job.source_sha256) throw pickupError(409,"game_details_source_conflict");
      } catch (error) {
        if (error.code !== "SQLITE_CANTOPEN") throw error;
      } finally { details?.close(); }

      const free = await requireHeadroom(storage.incoming);
      extraction = await storage.createExtractionDirectory();
      const maxBytes = Math.min(config.PICKUP_MAX_EXTRACTED_BYTES, free);
      let validated;
      try {
        validated = await validateArchive({ archivePath:archive, extractionPath:extraction,
          matchId:job.match_id, round:job.round_number, maxFiles:config.PICKUP_MAX_ARCHIVE_FILES,
          maxBytes, zstdCommand:config.PICKUP_ZSTD_COMMAND });
      } catch (error) {
        if (maxBytes < config.PICKUP_MAX_EXTRACTED_BYTES && error.code === "archive_extracted_size_exceeded") {
          throw pickupError(503,"replay_storage_headroom",{cause:error});
        }
        throw error;
      }
      await storage.remove(extraction);
      extraction = null;
      if (!validated.complete || validated.manifest.write_error) throw pickupError(422,"replay_round_incomplete");
      if (await hashFile(archive) !== job.source_sha256) throw pickupError(422,"staged_archive_changed");
      const identity = { ...job, schema_version:validated.manifest.schema_version };
      const elo = new Database(config.ELO_DB,{fileMustExist:true,timeout:10000});
      try {
        const evidence = { matchId:job.match_id, round:job.round_number, sha256:job.source_sha256,
          map:validated.manifest.map, startedAtEpoch:validated.manifest.started_at_epoch, roster:validated.roster };
        elo.transaction(() => {
          for (const table of ["pickup_flag_carry_rounds","pickup_flag_death_rounds","pickup_kill_rounds"]) {
            const indexed = elo.prepare(`SELECT artifact_sha256 FROM ${table} WHERE match_id=? AND round_number=?`).get(job.match_id,job.round_number);
            if (indexed?.artifact_sha256 && indexed.artifact_sha256 !== job.source_sha256) throw pickupError(409,"replay_index_source_conflict");
          }
          createFlagCarryStore(elo).saveRound({ ...evidence, flagCarryBySession:validated.flagCarryBySession, flagCarries:validated.flagCarries });
          if (Array.isArray(validated.flagDeaths)) createFlagDeathStore(elo).saveRound({ ...evidence, deaths:validated.flagDeaths });
          if (Array.isArray(validated.kills)) createKillLocationStore(elo).saveRound({ ...evidence, kills:validated.kills });
        }).immediate();
      } finally { elo.close(); }
      let existing;
      try { existing = verifyImportedRound(config.GAME_DETAILS_DB,identity); }
      catch { /* Missing or corrupt package is rebuilt from the retained archive. */ }
      if (!existing) {
        await requireHeadroom(path.dirname(config.GAME_DETAILS_DB));
        const converted = await convertRound({ archive, destination:config.GAME_DETAILS_DB, elo:config.ELO_DB,
          match:job.match_id, round:job.round_number });
        verifyImportedRound(config.GAME_DETAILS_DB,identity,converted.revision);
      }
      db.prepare("UPDATE game_detail_intake SET state='ready',imported_at=?,next_attempt=0,last_error=NULL WHERE id=?")
        .run(Math.floor(Date.now()/1000),job.id);
      result[existing ? "unchanged" : "imported"]++;
      console.log(`[game-details intake] ${job.match_id}/${job.round_number}: playback and replay indexes ready`);
    } catch (error) {
      const blocked = error.status >= 400 && error.status < 500;
      const nextAttempt = blocked ? 0 : Math.floor(Date.now()/1000) + Math.min(3600,300 * 2 ** Math.min(job.attempts,4));
      db.prepare("UPDATE game_detail_intake SET state=?,next_attempt=?,last_error=? WHERE id=?")
        .run(blocked ? "blocked" : "retry", nextAttempt, String(error.message).slice(0,500),job.id);
      result[blocked ? "blocked" : "failed"]++;
      console.error(`[game-details intake] ${job.match_id}/${job.round_number}: ${blocked ? "blocked" : "will retry"}: ${error.message}`);
    } finally {
      if (extraction) {
        try { await storage.remove(extraction); }
        catch { console.error(`[game-details intake] ${job.match_id}/${job.round_number}: temporary extraction cleanup failed`); }
      }
    }
  }
  return result;
}

async function runQueuedImports({ queue, storage, destination, elo, limit = 4, logger = console, shouldStop = () => false }) {
  const result = { imported: 0, unchanged: 0, failed: 0 };
  for (const job of queue.due(limit)) {
    if (shouldStop()) break;
    queue.attempting(job.artifact_id);
    try {
      // Historical imports may already contain this exact source. Verify the
      // package first so those jobs never need to open or hash the archive.
      let existing;
      try { existing = verifyImportedRound(destination, job); }
      catch { /* Missing or invalid packages must be imported/repaired below. */ }
      if (existing) {
        queue.success(job, existing.revision, undefined, existing.recordedAt);
        result.unchanged++;
        logger.log(`[game-details] ${job.match_id}/${job.round_number}: already stored/verified; archive skipped`);
        continue;
      }
      const converted = await convertRound({ archive: storage.artifactPath(job.storage_key), destination,
        match: job.match_id, round: job.round_number, elo, skipExisting: true, log: text => logger.log(text) });
      const verified = verifyImportedRound(destination, job, converted.revision);
      queue.success(job, verified.revision, undefined, verified.recordedAt);
      result[converted.skipped ? "unchanged" : "imported"]++;
      logger.log(`[game-details] ${job.match_id}/${job.round_number}: ${converted.skipped ? "unchanged/verified" : "imported/verified"}`);
    } catch (error) {
      queue.failure(job, error); result.failed++;
      logger.error(`[game-details] ${job.match_id}/${job.round_number}: retry in 15 minutes: ${error.message}`);
    }
  }
  return result;
}

// One-time historical reconciliation verifies existing DB packages only. It
// never converts a missing package, reads source archives, or deletes bytes.
async function reconcileImportedRounds({ queue, destination, limit = 10000, logger = console, shouldStop = () => false }) {
  const result = { verified: 0, failed: 0, remaining: false };
  let afterId = 0, count = 0;
  while (count < limit && !shouldStop()) {
    const jobs = queue.reconcilable(afterId, Math.min(100, limit - count));
    if (!jobs.length) break;
    for (const job of jobs) {
      if (shouldStop()) break;
      afterId = job.artifact_id; count++;
      try {
        const verified = verifyImportedRound(destination, job);
        queue.success(job, verified.revision, undefined, verified.recordedAt);
        result.verified++;
      } catch (error) {
        queue.failure(job, error); result.failed++;
        logger.error(`[game-details reconcile] ${job.match_id}/${job.round_number}: retained: ${error.message}`);
      }
    }
  }
  result.remaining = queue.reconcilable(afterId, 1).length > 0;
  return result;
}

function verifyMapIndexes(elo, job) {
  const db = new Database(elo, { readonly: true, fileMustExist: true });
  try {
    const tables = ["pickup_flag_carry_rounds"];
    if (job.schema_version >= 6) tables.push("pickup_kill_rounds", "pickup_flag_death_rounds");
    for (const table of tables) {
      const row = db.prepare(`SELECT artifact_sha256 FROM ${table} WHERE match_id=? AND round_number=?`).get(job.match_id, job.round_number);
      if (row?.artifact_sha256 !== job.source_sha256) throw new Error(`Required ELO index missing or mismatched: ${table}`);
    }
  } finally { db.close(); }
}

async function pruneArchives({ queue, storage, destination, elo, retentionDays = 14, dryRun = true, logger = console, shouldStop = () => false }) {
  if (!Number.isInteger(retentionDays) || retentionDays < 14) throw new Error("Archive retention must be at least 14 days");
  const result = { eligible: 0, deleted: 0, blocked: 0, already_missing: 0, scanned: 0, eligible_bytes: 0, more_candidates: false };
  const root = await fs.realpath(storage.artifacts);
  const now = Math.floor(Date.now() / 1000);
  let cursor = null;
  while (!shouldStop()) {
    const jobs = queue.expired(retentionDays, now, cursor);
    if (!jobs.length) break;
    for (const job of jobs) {
      if (shouldStop()) break;
      cursor = { epoch: job.retention_epoch, id: job.artifact_id };
      result.scanned++;
      try {
        const databaseBefore = await fs.stat(destination);
        const verified = verifyImportedRound(destination, job);
        // Recheck age from the verified retained package, not just discovery
        // metadata. Missing/invalid recording dates conservatively use upload age.
        const retainedSince = verified.recordedAt ?? job.uploaded_at;
        if (!Number.isSafeInteger(retainedSince) || retainedSince < 1 || retainedSince > Math.floor(Date.now() / 1000) - retentionDays * 86400) {
          throw new Error("Recording/upload is still inside the retention window");
        }
        if (job.recorded_at != null && verified.recordedAt !== job.recorded_at) throw new Error("Recording date does not match verified package; reconcile before cleanup");
        verifyMapIndexes(elo, job);
        const archive = storage.artifactPath(job.storage_key);
        if (path.basename(path.dirname(archive)) !== job.match_id ||
            !new RegExp(`^round-0*${job.round_number}-${job.source_sha256}\\.tar\\.zst$`).test(path.basename(archive))) throw new Error("Archive path identity mismatch");
        let info;
        try { info = await fs.lstat(archive); }
        catch (error) {
          if (error.code !== "ENOENT") throw error;
          logger.log(`[game-details cleanup] ${job.match_id}/${job.round_number}: already missing; database verified`);
          result.already_missing++;
          if (!dryRun) queue.deleted(job.artifact_id);
          continue;
        }
        if (!info.isFile() || info.isSymbolicLink()) throw new Error("Archive is not a regular file");
        const realFile = await fs.realpath(archive);
        if (!realFile.startsWith(root + path.sep)) throw new Error("Archive resolves outside artifact storage");
        if (await hashFile(realFile) !== job.source_sha256) throw new Error("Archive checksum mismatch; retained for review");
        const databaseAfter = await fs.stat(destination), finalFile = await fs.lstat(realFile);
        if (databaseBefore.ino !== databaseAfter.ino || databaseBefore.size !== databaseAfter.size || databaseBefore.mtimeMs !== databaseAfter.mtimeMs ||
            finalFile.ino !== info.ino || finalFile.size !== info.size || finalFile.mtimeMs !== info.mtimeMs || !finalFile.isFile()) throw new Error("Database/archive changed during verification");
        result.eligible++;
        result.eligible_bytes += info.size;
        logger.log(`[game-details cleanup] ${dryRun ? "would delete" : "deleting"}: ${realFile}`);
        if (!dryRun) { await fs.unlink(realFile); queue.deleted(job.artifact_id); result.deleted++; }
      } catch (error) {
        result.blocked++;
        if (!dryRun) queue.cleanupBlocked(job.artifact_id, error);
        logger.error(`[game-details cleanup] ${job.match_id}/${job.round_number}: retained: ${error.message}`);
      }
      // Missing/blocked records must not consume the removal batch. Advance with
      // a stable keyset cursor even in a read-only preview, without tombstoning.
      if (result.eligible >= 100) {
        result.more_candidates = queue.expired(retentionDays, now, cursor).length > 0;
        return result;
      }
    }
  }
  return result;
}

module.exports = { verifyImportedRound, runQueuedImports, runStagedImports, reconcileImportedRounds, pruneArchives };
