#!/usr/bin/env node
"use strict";

const { spawn } = require("node:child_process");
const fs = require("node:fs/promises");
const path = require("node:path");
const readline = require("node:readline");
const Database = require("better-sqlite3");
const config = require("../src/config");
const { createDatabase } = require("../src/db");
const { getPickupPool, closePickupPool } = require("../src/db/pickupMariadb");
const { PickupStorage } = require("../src/pickup/storage");
const { createFlagCarryAccumulator, measureCarryDistances, recordedFlagCarries, summarizeFlagCarries } = require("../src/pickup/flagCarry");
const { createFlagCarryStore } = require("../src/pickup/flagCarryStore");
const { hashFile } = require("../src/pickup/gameDetailsPilot");
const { validateManifest } = require("../src/pickup/manifest");

const sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

async function retrySqliteBusy(label, action) {
  for (let attempt = 1; attempt <= 12; attempt += 1) {
    try {
      return action();
    } catch (error) {
      if (!/^SQLITE_(BUSY|LOCKED)(_|$)/.test(String(error.code || "")) || attempt === 12) throw error;
      const delayMs = Math.min(attempt * 1000, 10000);
      console.warn(`${label}: SQLite is busy; retrying in ${delayMs / 1000}s (${attempt}/12)`);
      await sleep(delayMs);
    }
  }
}

async function readMember(archivePath, member, consume) {
  const child = spawn("tar", ["--zstd", "-xOf", archivePath, member], {
    stdio: ["ignore", "pipe", "pipe"]
  });
  let stderr = "";
  child.stderr.on("data", chunk => { stderr = (stderr + chunk.toString()).slice(-2000); });
  const complete = new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", code => code === 0 ? resolve() : reject(new Error(`tar exited ${code}: ${stderr}`)));
  });
  try {
    const result = await consume(child.stdout);
    await complete;
    return result;
  } catch (error) {
    child.kill();
    await complete.catch(() => {});
    throw error;
  }
}

async function readCarryFromArchive(archivePath) {
  const carries = await readMember(archivePath, "objectives.csv", async stream => {
    const lines = readline.createInterface({ input: stream, crlfDelay: Infinity });
    const carry = createFlagCarryAccumulator();
    let headers = null;
    let indexes = null;
    try {
      for await (const line of lines) {
        if (!headers) {
          headers = line.replace(/^\uFEFF/, "").replace(/\r$/, "").split(",")
            .map(name => name.trim().toLowerCase());
          indexes = ["time_ms", "objective_id", "carrier_session"]
            .map(name => headers.indexOf(name));
          if (indexes.includes(-1)) {
            throw new Error(`Unsupported objectives.csv header: ${headers.join(",")}`);
          }
          continue;
        }
        if (!line) continue;
        const fields = line.replace(/\r$/, "").split(",");
        if (fields.length !== headers.length) throw new Error("Invalid objectives.csv row");
        carry.add({
          time_ms: fields[indexes[0]],
          objective_id: fields[indexes[1]],
          carrier_session: fields[indexes[2]]
        });
      }
      if (!headers) throw new Error("Empty objectives.csv");
      return carry.finish();
    } finally {
      lines.close();
    }
  });
  const seenSessions = carries.length
    ? await readMember(archivePath, "players.csv", stream =>
      measureCarryDistances(stream, carries))
    : new Set();
  const recordedCarries = recordedFlagCarries(carries, seenSessions);
  return { carries: recordedCarries, summaries: summarizeFlagCarries(recordedCarries) };
}

async function backfillStagedArchive(filename) {
  const archive = await fs.realpath(filename);
  const name = /^round-(\d{1,4})-([a-f0-9]{64})\.tar\.zst$/.exec(path.basename(archive));
  const matchId = path.basename(path.dirname(archive));
  if (!name || !/^[A-Za-z0-9_-]{1,64}$/.test(matchId) || Number(name[1]) < 1 || !(await fs.stat(archive)).isFile()) {
    throw new Error("Expected a staged MATCH_ID/round-NN-SHA256.tar.zst archive");
  }
  const [, roundText, sha256] = name;
  const round = Number(roundText);
  const details = new Database(config.GAME_DETAILS_DB,{readonly:true,fileMustExist:true});
  let imported, roster;
  try {
    imported = details.prepare(`SELECT r.id,r.map,r.source_sha256 FROM detail_rounds r
      JOIN detail_packages p ON p.round_id=r.id WHERE r.match_id=? AND r.round_number=?
      AND p.format='game-details-pilot-v1' AND p.encoding='json+gzip' ORDER BY r.id DESC LIMIT 1`).get(matchId,round);
    if (imported?.source_sha256 !== sha256) throw new Error("Import the matching archive into Game Details first");
    roster = details.prepare("SELECT session_id AS sessionIndex,steam_id AS steamId FROM detail_players WHERE round_id=?").all(imported.id);
  } finally { details.close(); }
  if (!roster.length) throw new Error("Matching Game Details roster is empty");
  if (await hashFile(archive) !== sha256) throw new Error("Staged archive checksum mismatch");
  const manifest = await readMember(archive,"manifest.json",async stream => {
    const chunks = [];
    let bytes = 0;
    for await (const chunk of stream) {
      bytes += chunk.length;
      if (bytes > 65536) throw new Error("Oversized archive manifest");
      chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  });
  validateManifest(manifest,{matchId,round,complete:true});
  if (!manifest.complete || manifest.write_error || manifest.map !== imported.map) throw new Error("Archived round does not match Game Details");
  const { carries, summaries } = await readCarryFromArchive(archive);
  if (await hashFile(archive) !== sha256) throw new Error("Staged archive changed during backfill");
  const db = new Database(config.ELO_DB,{fileMustExist:true,timeout:10000});
  try {
    const store = createFlagCarryStore(db);
    const saved = await retrySqliteBusy(`Saving ${matchId} round ${round}`,()=>store.saveRound({
      matchId,round,map:manifest.map,startedAtEpoch:manifest.started_at_epoch,sha256,roster,
      flagCarryBySession:summaries,flagCarries:carries
    }));
    console.log(JSON.stringify({matchId,round,status:saved?"indexed":"unchanged",recordedCarries:carries.length}));
  } finally { db.close(); }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length) {
    if (args.length !== 2 || args[0] !== "--archive") throw new Error("Usage: node scripts/backfillPickupFlagCarry.js [--archive MATCH_ID/round-NN-SHA256.tar.zst]");
    await backfillStagedArchive(args[1]);
    return;
  }
  config.validatePickupConfiguration();
  const pool = getPickupPool(config);
  const db = await retrySqliteBusy("Opening elo.db", () =>
    createDatabase(config.ELO_DB, config.ANALYTICS_RETENTION_DAYS));
  const flagCarryStore = createFlagCarryStore(db);
  const storage = new PickupStorage(config.PICKUP_STORAGE_PATH, { publicRoot: config.PUBLIC_DIR });
  try {
    await storage.ensureReady();
    const [artifacts] = await pool.execute(`
      SELECT a.id AS artifact_id, a.storage_key, a.sha256, r.id AS round_pk,
             r.round_number, r.map, UNIX_TIMESTAMP(r.started_at) AS started_at_epoch,
             m.match_id
      FROM pickup_artifacts a
      JOIN pickup_rounds r ON r.id = a.round_pk
      JOIN pickup_matches m ON m.id = r.match_pk
      WHERE a.artifact_kind = 'round_replay' AND a.status = 'verified'
        AND a.is_primary = 1 AND r.status = 'complete'
      ORDER BY a.id
    `);
    let completed = 0;
    let skipped = 0;
    for (const artifact of artifacts) {
      const sha256 = String(artifact.sha256);
      if (await retrySqliteBusy(`Checking artifact ${artifact.artifact_id}`, () =>
        flagCarryStore.hasRound(artifact.match_id, artifact.round_number, sha256))) {
        skipped += 1;
        continue;
      }
      const archivePath = storage.artifactPath(artifact.storage_key);
      const { carries, summaries } = await readCarryFromArchive(archivePath);
      const [sessions] = await pool.execute(`
        SELECT rp.session_id AS session_index, p.steamid AS steam_id
        FROM pickup_round_players rp
        JOIN pickup_players p ON p.id = rp.player_pk
        WHERE rp.round_pk = ?
      `, [artifact.round_pk]);
      const round = {
        matchId: artifact.match_id,
        round: artifact.round_number,
        map: artifact.map,
        startedAtEpoch: Number(artifact.started_at_epoch),
        sha256,
        roster: sessions.map(session => ({
          sessionIndex: Number(session.session_index), steamId: session.steam_id
        })),
        flagCarryBySession: summaries,
        flagCarries: carries
      };
      const saved = await retrySqliteBusy(`Saving artifact ${artifact.artifact_id}`, () =>
        flagCarryStore.saveRound(round));
      if (!saved) {
        skipped += 1;
        continue;
      }
      completed += 1;
      console.log(`Processed artifact ${artifact.artifact_id} (${completed} new, ${skipped} already saved)`);
    }
    console.log(`Flag carry backfill complete: ${completed} new, ${skipped} already saved, ${artifacts.length} total`);
  } finally {
    db.close();
    await closePickupPool();
  }
}

main().catch(error => {
  console.error("Flag carry backfill failed:", error);
  process.exitCode = 1;
});
