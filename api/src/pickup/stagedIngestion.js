"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const { openGameDetailsQueue } = require("./gameDetailsQueue");
const { PickupIngestion, streamRequestToFile } = require("./ingestion");
const { pickupError } = require("./errors");
const { hashFile } = require("./gameDetailsPilot");

const MIN_FREE_BYTES = 1024 * 1024 * 1024;

async function requireHeadroom(directory, reservedBytes = 0) {
  const { bavail, bsize } = await fs.statfs(directory, { bigint:true });
  if (bavail * bsize < BigInt(MIN_FREE_BYTES + reservedBytes)) {
    throw pickupError(503, "replay_storage_headroom");
  }
  return Number(bavail * bsize - BigInt(MIN_FREE_BYTES));
}

async function syncFile(filename) {
  const file = await fs.open(filename, "r");
  try { await file.sync(); } finally { await file.close(); }
}

class StagedPickupIngestion extends PickupIngestion {
  constructor({ config, storage, queuePath, logger = console }) {
    super({ config, storage, logger });
    this.queuePath = queuePath;
    this.uploading = false;
  }

  async ingest(request, metadata) {
    if (this.uploading) {
      request.resume();
      throw pickupError(503, "replay_upload_busy");
    }
    this.uploading = true;
    let temporary, queue;
    let stage = "open_intake";
    try {
      await this.storage.ensureReady();
      queue = openGameDetailsQueue(this.queuePath);
      queue.db.pragma("synchronous=FULL");
      const lookup = queue.db.prepare("SELECT * FROM game_detail_intake WHERE match_id=? AND round_number=?");
      const previous = lookup.get(metadata.matchId, metadata.round);
      if (previous && (previous.source_sha256 !== metadata.sha256 || previous.byte_size !== metadata.contentLength)) {
        throw pickupError(409, "replay_archive_identity_conflict");
      }
      let archivePresent = false;
      if (previous) {
        const info = await fs.lstat(this.storage.artifactPath(previous.storage_key)).catch(error => {
          if (error.code !== "ENOENT") throw error;
          return null;
        });
        archivePresent = info?.isFile() && info.size === previous.byte_size;
      }
      if (previous && (archivePresent || previous.state === "ready")) {
        request.resume();
        return this.receipt(previous, metadata, false);
      }

      stage = "receive";
      await requireHeadroom(this.storage.incoming, metadata.contentLength);
      temporary = await this.storage.createIncoming();
      await streamRequestToFile(request, temporary, metadata, this.config.maxUploadBytes);
      await syncFile(temporary);

      stage = "stage_archive";
      const key = path.posix.join("intake", metadata.matchId,
        `round-${String(metadata.round).padStart(2, "0")}-${metadata.sha256}.tar.zst`);
      const destination = this.storage.artifactPath(key);
      try {
        await this.storage.promote(temporary, key);
      } catch (error) {
        // A crash after publishing the file but before saving its receipt is recoverable.
        if (error.code !== "artifact_storage_conflict") throw error;
        const info = await fs.lstat(destination);
        if (!info.isFile() || info.size !== metadata.contentLength || await hashFile(destination) !== metadata.sha256) throw error;
      }
      if (process.platform !== "win32") {
        const last = path.dirname(path.resolve(this.storage.root));
        for (let directory = path.dirname(destination); ; directory = path.dirname(directory)) {
          await syncFile(directory);
          if (directory === last) break;
        }
      }

      stage = "save_receipt";
      const receipt = queue.db.transaction(() => {
        const current = lookup.get(metadata.matchId, metadata.round);
        if (current && (current.source_sha256 !== metadata.sha256 || current.byte_size !== metadata.contentLength)) {
          throw pickupError(409, "replay_archive_identity_conflict");
        }
        if (current) return this.receipt(current, metadata, false);
        const now = Math.floor(Date.now() / 1000);
        queue.db.prepare(`INSERT INTO game_detail_intake
          (match_id,round_number,source_sha256,server_id,storage_key,byte_size,received_at,next_attempt)
          VALUES(?,?,?,?,?,?,?,?)`).run(metadata.matchId, metadata.round, metadata.sha256, metadata.serverId,
          key, metadata.contentLength, now, now);
        return this.receipt(lookup.get(metadata.matchId, metadata.round), metadata, true);
      }).immediate();
      return receipt;
    } catch (error) {
      request.resume();
      error.ingestionStage = stage;
      throw error;
    } finally {
      queue?.close();
      try { await this.storage.remove(temporary); }
      catch { this.logger.error?.("[pickup replay] intake_temporary_cleanup_failed"); }
      this.uploading = false;
    }
  }

  receipt(row, metadata, created) {
    return { created, artifactId:row.id, matchId:metadata.matchId, round:metadata.round,
      status:row.state === "ready" ? "complete" : "staged", sha256:row.source_sha256,
      byteSize:row.byte_size, storageKey:row.storage_key };
  }
}

module.exports = { StagedPickupIngestion, requireHeadroom };
