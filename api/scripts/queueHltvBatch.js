"use strict";

require("dotenv").config({ path: require("path").resolve(__dirname, "../.env"), quiet: true });
const { config } = require("../src/hltv/config");
const { Registry } = require("../src/hltv/registry");
const { queueRun, upstreamConfig } = require("../src/hltv/upstream");

function usage() {
  console.log("Usage: node scripts/queueHltvBatch.js [--dry-run] [--apply] [--retry-failed | --retry-memory-hours N] [--limit N]");
}

function options(argv) {
  const result = { apply: false, retryFailed: false, limit: 1000 };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--dry-run") { result.preview = true; continue; }
    if (arg === "--retry-memory-hours") {
      const hours = Number(argv[++i]);
      if (!Number.isSafeInteger(hours) || hours < 1 || hours > 8760) throw new Error("Expected 1-8760 hours");
      result.memorySince = Date.now() - hours * 3600000;
      continue;
    }
    if (arg === "--apply") { result.apply = true; continue; }
    if (arg === "--retry-failed") { result.retryFailed = true; continue; }
    if (arg === "--limit") {
      const value = Number(argv[++i]);
      if (!Number.isSafeInteger(value) || value < 1 || value > 10000) throw new Error("--limit must be an integer from 1 to 10000");
      result.limit = value;
      continue;
    }
    if (arg === "--help") { usage(); process.exit(0); }
    throw new Error(`Unknown argument: ${arg}`);
  }
  if (result.preview && result.apply) throw new Error("Choose dry-run or apply");
  if (result.memorySince && result.retryFailed) throw new Error("Choose a single retry mode");
  return result;
}

function memoryFailures(registry, since, limit) {
  return registry.db.prepare(`
    SELECT d.id,d.match_id,d.map,r.status AS last_status,r.error_code AS last_error
    FROM hltv_demos d JOIN hltv_upstream_runs r ON r.demo_id=d.id
    WHERE d.file_status='available' AND r.status='failed'
      AND r.error_code='insufficient_memory_headroom' AND r.finished_at>=?
      AND NOT EXISTS (SELECT 1 FROM hltv_source_recoveries c WHERE c.original_demo_id=d.id)
      AND NOT EXISTS (SELECT 1 FROM hltv_upstream_runs a WHERE a.demo_id=d.id AND a.status IN ('complete','queued','processing'))
      AND r.id=(SELECT x.id FROM hltv_upstream_runs x WHERE x.demo_id=d.id ORDER BY x.created_at DESC,x.id DESC LIMIT 1)
    ORDER BY r.finished_at,d.id LIMIT ?`).all(since, limit);
}

function candidates(registry, limit, retryFailed) {
  return registry.db.prepare(`
    SELECT d.id,d.match_id,d.server,d.map,d.file_status,
      (SELECT r.status FROM hltv_upstream_runs r WHERE r.demo_id=d.id ORDER BY r.created_at DESC,r.id DESC LIMIT 1) AS last_status,
      (SELECT r.error_code FROM hltv_upstream_runs r WHERE r.demo_id=d.id ORDER BY r.created_at DESC,r.id DESC LIMIT 1) AS last_error
    FROM hltv_demos d
    WHERE d.file_status='available'
      AND NOT EXISTS (SELECT 1 FROM hltv_source_recoveries c WHERE c.original_demo_id=d.id)
      AND NOT EXISTS (SELECT 1 FROM hltv_upstream_runs r WHERE r.demo_id=d.id AND r.status IN ('queued','processing'))
      AND (
        NOT EXISTS (SELECT 1 FROM hltv_upstream_runs r WHERE r.demo_id=d.id)
        OR (?=1 AND (SELECT r.status FROM hltv_upstream_runs r WHERE r.demo_id=d.id ORDER BY r.created_at DESC,r.id DESC LIMIT 1)='failed')
      )
    ORDER BY d.recorded_at,d.id LIMIT ?`).all(retryFailed ? 1 : 0, limit);
}

function main() {
  const opts = options(process.argv.slice(2));
  const cfg = config(), upstream = upstreamConfig();
  if (!cfg.enabled) throw new Error("HLTV registry is disabled");
  if (!upstream.enabled) throw new Error("HLTV upstream analysis is disabled");
  const registry = new Registry(cfg);
  try {
    const rows = opts.memorySince ? memoryFailures(registry, opts.memorySince, opts.limit)
      : candidates(registry, opts.limit, opts.retryFailed);
    const result = { mode: opts.apply ? "apply" : "dry_run", retry_failed: opts.retryFailed, candidates: rows.length, queued: 0, errors: [] };
    if (opts.memorySince) result.memory_since = new Date(opts.memorySince).toISOString();
    if (!opts.apply) {
      result.demos = rows.map(row => ({ id: row.id, match_id: row.match_id, map: row.map, last_status: row.last_status, last_error: row.last_error }));
      console.log(JSON.stringify(result));
      return;
    }
    for (const row of rows) {
      try {
        const queued = queueRun(registry, row.id, "batch-admin");
        if (queued.status === "queued") result.queued += 1;
      } catch (error) {
        result.errors.push({ id: row.id, match_id: row.match_id, error: error.message });
      }
    }
    console.log(JSON.stringify(result));
  } finally { registry.close(); }
}

try { main(); } catch (error) { console.error(`[HLTV batch queue] ${error.message}`); process.exitCode = 1; }
