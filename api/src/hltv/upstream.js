"use strict";
const fs = require("fs"), path = require("path"), crypto = require("crypto"), { spawn } = require("child_process");
const { Storage } = require("./storage");
const { activeRelease } = require("./upstreamRelease");
const DEFAULT_MEMORY_BYTES = 805306368;
const MEMORY_RESERVE_BYTES = 268435456;
const DEFAULT_NODE_HEAP_MIB = Math.floor(DEFAULT_MEMORY_BYTES / 2097152);
const DIAGNOSTICS={
  missing_map_asset:["scanner","Required private map or model assets are unavailable.",false,"Provision or verify the private BSP/model asset root before retrying."],
  missing_private_asset:["assets","Required private map or model assets are unavailable.",false,"Provision or verify the private BSP/model asset root before retrying."],
  missing_or_invalid_player_model:["assets","Required player-model assets are unavailable or invalid.",false,"Provision or verify the private player-model assets before retrying."],
  no_server_player_models:["scanner","The recording did not provide usable player-model references.",false,"Inspect the demo export and recording completeness before retrying."],
  no_verified_log_pairing:["pairing","No unique verified server-log round could be associated with this recording.",true,"Preserve or recover the correct parser log, then retry."],
  ambiguous_log_pairing:["pairing","More than one server-log round matched this recording.",true,"Inspect the pairing candidates before retrying."],
  demo_unfinalized_missing_directory:["decode","The demo recording is incomplete and has no finalized directory.",true,"Finalize or recover the original recording before retrying."],
  demo_checksum_mismatch:["source","The retained demo bytes no longer match their registered checksum.",false,"Quarantine the recording and reconcile it from a trusted source."],
  unsupported_upstream_scanner:["scanner","The active upstream release does not provide a compatible scanner.",false,"Restore a supported pinned upstream release before retrying."],
  upstream_scanner_incomplete:["scanner","The worker terminated before a complete scanner result was produced.",true,"Inspect the worker log and retry after resolving the reported condition."],
  upstream_scanner_timeout:["scanner","The scanner exceeded its bounded runtime.",true,"Inspect input size and worker capacity before retrying."],
  resource_limit:["worker","The analysis worker exceeded its configured resource limit.",true,"Inspect memory, CPU, storage headroom, and worker logs before retrying."],
  upstream_resource_limit:["worker","The analysis worker exceeded its configured resource limit.",true,"Inspect memory, CPU, storage headroom, and worker logs before retrying."],
  insufficient_memory_headroom:["worker","The host did not have enough available memory to start analysis safely.",true,"Wait for or provision sufficient host memory before retrying."],
  insufficient_storage_headroom:["worker","The private analysis storage does not have enough free space.",true,"Free or provision private storage before retrying."],
  invalid_log_manifest:["parser","The parser-log manifest is invalid.",false,"Inspect the parser-log manifest and source preservation records."],
  missing_parser_log_manifest:["parser","The parser-log manifest is unavailable.",true,"Restore the verified parser-log manifest before retrying."],
  missing_parser_result:["parser","The parser result is unavailable.",true,"Restore the verified parser result before retrying."],
  invalid_upstream_output:["worker","The analysis worker returned an invalid result.",true,"Inspect the worker log and retry after resolving the upstream failure."],
  log_source_checksum_mismatch:["parser","The parser log bytes do not match the recorded source checksum.",false,"Preserve the original source or inspect the immutable snapshot."],
  upstream_failed:["worker","The worker terminated before analysis completed.",true,"Inspect the recorded stage and worker log before retrying."]
};
function diagnosticForError(error, stage="worker") {
  const raw=String(error?.message||""), match=Object.keys(DIAGNOSTICS).find(code=>raw===code||raw.includes(code)), code=match==="upstream_resource_limit"?"resource_limit":match||"internal_failure";
  const row=DIAGNOSTICS[code]||[stage,"The analysis worker terminated before a complete result was produced.",true,"Inspect the worker log before retrying."];
  return {code,stage:row[0],message:row[1],retryable:row[2],next_action:row[3]};
}
function analysisNotificationPayload({demo,run,result,diagnostic,gapThreshold=7}) {
  const base={match_id:String(demo?.match_id||"Unknown match").slice(0,100),map:String(demo?.map||"Unknown map").slice(0,100),demo_id:demo?.id,run_id:run?.id};
  if(run?.status==="failed") {
    const safe=diagnostic||{code:"upstream_failed",stage:"worker",message:"The analysis worker terminated before analysis completed.",retryable:true,next_action:"Inspect the worker status and retry when ready."};
    return {...base,outcome:"failed",failure_code:String(safe.code).slice(0,80),failure_stage:String(safe.stage).slice(0,40),failure_message:String(safe.message).slice(0,500),retryable:Boolean(safe.retryable),next_action:String(safe.next_action).slice(0,500)};
  }
  const scanner=result?.scanner;
  if(run?.status!=="complete"||!scanner||scanner.version!=="upstream-runAnalysis"||!Array.isArray(scanner.findings))return null;
  const candidates=[];
  for(const finding of scanner.findings){
    if(!finding||!['track','snap'].includes(finding.kind)||!Number.isFinite(finding.time_seconds)||!Number.isFinite(finding.end_seconds)||finding.time_seconds<0||finding.end_seconds<finding.time_seconds)return null;
    const candidate={kind:finding.kind==="track"?"wall_track":"snap",player_name:typeof finding.player_name==="string"&&finding.player_name.trim()?finding.player_name.trim().slice(0,100):"Identity unavailable",time_seconds:Number(finding.time_seconds.toFixed(3))};
    if(finding.kind==="track"){
      if(finding.duration_seconds!=null&&!Number.isFinite(finding.duration_seconds))return null;
      candidate.duration_seconds=Number((finding.duration_seconds==null?finding.end_seconds-finding.time_seconds:finding.duration_seconds).toFixed(3));
    }
    candidates.push(candidate);
  }
  candidates.sort((a,b)=>a.time_seconds-b.time_seconds||a.kind.localeCompare(b.kind)||a.player_name.localeCompare(b.player_name));
  const groups=Array.isArray(result?.groups)?result.groups:[],conc=groups.filter(group=>group.state==="conc"),outside=groups.filter(group=>group.state==="outside"),concEligible=conc.reduce((sum,group)=>sum+Number(group.evidence_eligible||0),0),outsideEligible=outside.reduce((sum,group)=>sum+Number(group.evidence_eligible||0),0),concHits=conc.reduce((sum,group)=>sum+Number(group.strict||0),0),outsideHits=outside.reduce((sum,group)=>sum+Number(group.strict||0),0),comparison=concEligible>0&&outsideEligible>0?{conc_percent:100*concHits/concEligible,outside_percent:100*outsideHits/outsideEligible,gap_points:Math.abs(100*concHits/concEligible-100*outsideHits/outsideEligible),gap_threshold:gapThreshold}:{};
  return {...base,...comparison,outcome:candidates.length?"candidates_found":"completed_empty",wall_track_count:candidates.filter(f=>f.kind==="wall_track").length,snap_count:candidates.filter(f=>f.kind==="snap").length,candidate_count:candidates.length,candidates:candidates.slice(0,200)};
}
function upstreamConfig(env = process.env) {
  const memoryBytes = Number(env.HLTV_UPSTREAM_MEMORY_BYTES || DEFAULT_MEMORY_BYTES);
  if (!Number.isSafeInteger(memoryBytes) || memoryBytes < 268435456 || memoryBytes > 4294967296) throw new Error("Invalid HLTV_UPSTREAM_MEMORY_BYTES");
  const timeoutSeconds = Number(env.HLTV_UPSTREAM_TIMEOUT_SECONDS || 3600);
  if (!Number.isInteger(timeoutSeconds) || timeoutSeconds < 180 || timeoutSeconds > 14400) throw new Error("Invalid HLTV_UPSTREAM_TIMEOUT_SECONDS");
  return { enabled: env.HLTV_UPSTREAM_ENABLED === "true", root: env.HLTV_UPSTREAM_ROOT || "/opt/noname-hltv-tools",
    python: env.HLTV_UPSTREAM_PYTHON || "python3", logsRoot: env.HLTV_PARSER_LOG_ROOT || "/var/lib/noname-parser", memoryBytes, timeoutSeconds,
    statisticsEnabled: env.HLTV_STATISTICS_ENABLED === "true", statisticsAutoCollect:(env.HLTV_STATISTICS_AUTO_COLLECT ?? "true") === "true",assetsRoot: env.HLTV_ASSETS_ROOT || "/srv/noname-hltv-assets",
    gapReviewEnabled:env.HLTV_AIM_GAP_REVIEW_ENABLED === "true",aimReview:require("./aimReviewPolicy").aimReviewConfig(env) };
}
function resolveBinary(bin) {
  const candidates = path.isAbsolute(bin) ? [bin] : (process.env.PATH || "").split(path.delimiter).map(dir => path.join(dir, bin));
  for (const candidate of candidates) { try { fs.accessSync(candidate, fs.constants.X_OK); return fs.realpathSync(candidate); } catch {} }
  throw new Error("upstream_executable_unavailable");
}
function sandboxCommand(bin, args, directory, memoryBytes = DEFAULT_MEMORY_BYTES, timeoutSeconds = 180) {
  if (process.platform !== "linux") throw new Error("upstream_worker_requires_linux_systemd");
  return { bin: "systemd-run", args: ["--quiet", "--pipe", "--wait", "--collect", "--service-type=exec",
    "--uid=" + process.getuid(), "--property=MemoryMax=" + memoryBytes, "--property=MemorySwapMax=0",
    "--property=RuntimeMaxSec=" + timeoutSeconds, "--property=TimeoutStopSec=5", "--property=TasksMax=16", "--property=CPUQuota=100%",
    "--property=Nice=19", "--property=CPUWeight=10", "--property=IOWeight=10",
    "--property=NoNewPrivileges=yes", "--property=PrivateNetwork=yes", "--property=PrivateTmp=yes",
    "--property=ProtectSystem=strict", "--property=ReadWritePaths=" + directory,
    "--", resolveBinary(bin), ...args] };
}
function cleanupScratch(registry, runId) {
  if (!/^[a-f0-9-]{36}$/.test(runId)) throw new Error("Invalid scratch identity");
  const cache = path.join(registry.storage.root, "cache"), directory = path.join(cache, "ghosty-" + runId);
  if (!fs.existsSync(directory)) return;
  if (fs.realpathSync(cache) !== cache || fs.realpathSync(directory) !== directory || fs.lstatSync(directory).isSymbolicLink()) throw new Error("Unsafe scratch directory");
  const allowed = new Set(["meta.json.gz", "data.bin.gz", "matched-log.json", "assets.bin", "statistics.json", "pipe-timings.json", "accepted-log.bin", "source-manifest.json", "preserved-source.log"]);
  for (const name of fs.readdirSync(directory)) {
    if (!allowed.has(name)) continue;
    const target = path.join(directory, name), stat = fs.lstatSync(target);
    if (stat.isFile() && !stat.isSymbolicLink()) fs.unlinkSync(target);
  }
  if (!fs.readdirSync(directory).length) fs.rmdirSync(directory);
}
function reapScratch(registry) {
  const cache = path.join(registry.storage.root, "cache");
  if (!fs.existsSync(cache)) return;
  if (fs.realpathSync(cache) !== cache) throw new Error("Unsafe cache directory");
  for (const entry of fs.readdirSync(cache, { withFileTypes: true })) {
    const match = /^ghosty-([a-f0-9-]{36})$/.exec(entry.name);
    if (!match || !entry.isDirectory() || entry.isSymbolicLink()) continue;
    const row = registry.db.prepare("SELECT status FROM hltv_upstream_runs WHERE id=?").get(match[1]);
    if (row && ["complete", "failed"].includes(row.status)) cleanupScratch(registry, match[1]);
  }
}
function queueRun(registry, demoId, actor) {
  return registry.db.transaction(() => {
    const demo = registry.get(demoId);
    if (!["available", "deleting"].includes(demo.file_status)) throw new Error("Demo unavailable");
    registry.storage.resolve(demo.storage_key);
    const existing = registry.db.prepare("SELECT id,status FROM hltv_upstream_runs WHERE demo_id=? AND status IN ('queued','processing')").get(demoId);
    if (existing) return existing;
    if (demo.file_status === "deleting") registry.db.prepare("UPDATE hltv_demos SET file_status='available' WHERE id=?").run(demoId);
    const id = crypto.randomUUID(), hold = registry.hold(demoId, "Ghosty upstream analysis " + id, actor);
    registry.db.prepare("INSERT INTO hltv_upstream_runs(id,demo_id,hold_id,status,requested_by,created_at) VALUES(?,?,?,'queued',?,?)").run(id, demoId, hold, actor, Date.now());
    registry.audit(demoId, actor, "upstream_queued", { run_id: id });
    return { id, status: "queued" };
  }).immediate();
}
function child(bin, args, input, timeout = 180000, stage, unit) {
  return new Promise((resolve, reject) => {
    const processEnv = { PATH: process.env.PATH || "", SYSTEMROOT: process.env.SYSTEMROOT || "", LANG: "C.UTF-8" };
    const worker = spawn(bin, args, { stdio: ["pipe", "pipe", "pipe"], windowsHide: true, env: processEnv });
    const started = Date.now();
    let stdout = [], size = 0, error = "", limit;
    const stop = reason => {
      if (limit) return;
      limit = reason;
      if (!unit) { worker.kill("SIGKILL"); return; }
      const stopper = spawn("systemctl", ["stop", unit], { stdio: "ignore", env: processEnv });
      stopper.on("error", () => worker.kill("SIGKILL"));
      stopper.on("close", code => { if (code !== 0) worker.kill("SIGKILL"); });
    };
    const timer = setTimeout(() => stop("timeout"), timeout);
    const activity = unit && setInterval(() => {
      if (require("../lib/background").live()) stop("live_pickup");
    }, 2000);
    worker.once("close", () => clearInterval(activity));
    worker.stdout.on("data", bytes => { size += bytes.length; if (size > 2 * 1024 * 1024) stop("stdout"); else stdout.push(bytes); });
    worker.stderr.on("data", bytes => { error = (error + bytes.toString()).slice(-2000); });
    worker.on("error", error => { clearTimeout(timer); reject(error); });
    worker.stdin.on("error", () => {});
    worker.on("close", code => {
      clearTimeout(timer);
      if (limit === "live_pickup") return reject(new Error("live_pickup"));
      if (limit || code !== 0) {
        let detail = error || Buffer.concat(stdout).toString("utf8").slice(0, 1000);
        try { detail = JSON.parse(detail).error || detail; } catch {}
        const failure = new Error(limit ? "upstream_resource_limit" : "upstream_process_failed: " + detail);
        if (stage && (limit || detail.includes("upstream_scanner_timeout"))) {
          failure.diagnostics = { stage, limit: limit || "scanner_timeout", elapsed_ms: Date.now() - started };
        }
        return reject(failure);
      }
      try { resolve(JSON.parse(Buffer.concat(stdout).toString("utf8"))); } catch { reject(new Error("invalid_upstream_output")); }
    });
    worker.stdin.end(input ? JSON.stringify(input) : "");
  });
}
function resolveParserLogs(root, matchId) {
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(matchId)) throw new Error("invalid_match_identity");
  const logs = new Storage(root, { readonly: true });
  const logDir = path.join(logs.root, matchId);
  let logManifest, logResult;
  try { logManifest = logs.resolve(matchId + "/manifest.json", ".json"); } catch (error) { if (error.code === "ENOENT") { const missing=new Error("missing_parser_log_manifest");missing.code="ENOENT";throw missing; } throw error; }
  try { logResult = logs.resolve(matchId + "/result.json", ".json"); } catch (error) { if (error.code === "ENOENT") { const missing=new Error("missing_parser_result");missing.code="ENOENT";throw missing; } throw error; }
  if (fs.statSync(logManifest).size > 65536) throw new Error("invalid_parser_log_manifest");
  const names = JSON.parse(fs.readFileSync(logManifest, "utf8")).logs;
  if (!Array.isArray(names) || names.length < 1 || names.length > 2 || !names.every((name, i) => name === `round-${i + 1}.log`)) throw new Error("invalid_parser_log_manifest");
  for (const name of names) logs.resolve(matchId + "/" + name, ".log");
  return { logDir, logManifest, logResult, logCount: names.length };
}
// The translation supervisor takes an exclusive flock before checking our queue
// and keeps it through docker stop. A committed processing row blocks new leases.
async function waitForTranslationDrain() {
  if (process.platform !== "linux") return;
  let fd;
  try {
    fd = fs.openSync("/run/pug-translation/workload.lock", "r");
  } catch (error) {
    if (error.code === "ENOENT") return; // No on-demand supervisor installed.
    throw error;
  }
  try {
    await new Promise((resolve, reject) => {
      const child = spawn("/usr/bin/flock", ["-s", "-w", "90", "3"], {
        stdio: ["ignore", "ignore", "ignore", fd],
      });
      child.on("error", reject);
      child.on("close", code => code === 0 ? resolve() : reject(new Error("translation drain unavailable")));
    });
  } finally {
    fs.closeSync(fd);
  }
}

async function runPending(registry, options) {
  if (options.runId != null && !/^[a-f0-9-]{36}$/.test(options.runId)) throw new Error("Invalid upstream run ID");
  if (!options.enabled) return { enabled: false, processed: 0 };
  // Startup recovery never treats interrupted work as a successful result.
  registry.db.transaction(() => {
    registry.db.prepare("UPDATE hltv_upstream_runs SET status='failed',finished_at=?,error_code='worker_interrupted' WHERE status='processing' AND COALESCE((SELECT touched_at FROM hltv_upstream_heartbeats h WHERE h.run_id=hltv_upstream_runs.id),started_at)<?")
      .run(Date.now(), Date.now() - 600000);
  }).immediate();
  reapScratch(registry);
  const {queueAutomaticStatistics,releaseStatisticsLeases}=require("./statisticsQueue");
  releaseStatisticsLeases(registry);
  const scheduled = options.runId ? null : queueAutomaticStatistics(registry,options);
  const run = registry.db.transaction(() => {
    if (registry.db.prepare("SELECT 1 FROM hltv_upstream_runs WHERE status='processing'").get()) return null;
    const run = registry.db.prepare("SELECT * FROM hltv_upstream_runs WHERE status='queued' AND (?=1 OR requested_by<>'statistics-scheduler') AND (? IS NULL OR id=?) ORDER BY created_at,id LIMIT 1").get(Number(options.statisticsEnabled===true), options.runId || null, options.runId || null);
    if (run) registry.db.prepare("UPDATE hltv_upstream_runs SET status='processing',started_at=? WHERE id=?").run(Date.now(), run.id);
    return run;
  }).immediate();
  if (!run) return { enabled: true, processed: 0, ...(scheduled?.skipped ? { skipped: scheduled.skipped } : {}), ...(options.runId ? {run_id:options.runId,reason:"requested_run_not_queued_or_worker_busy"} : {}) };
  const touch=()=>registry.db.prepare("INSERT INTO hltv_upstream_heartbeats(run_id,touched_at) VALUES(?,?) ON CONFLICT(run_id) DO UPDATE SET touched_at=excluded.touched_at").run(run.id,Date.now());
  touch();
  const heartbeat=setInterval(()=>{try{touch();}catch(error){console.error("[HLTV upstream] heartbeat deferred:",error.code||error.name);}},60000);
  heartbeat.unref();
  let directory;
  function defer(reason, details = {}) {
    registry.db.transaction(() => {
      registry.db.prepare("DELETE FROM hltv_upstream_heartbeats WHERE run_id=?").run(run.id);
      registry.db.prepare("UPDATE hltv_upstream_runs SET status='queued',started_at=NULL WHERE id=? AND status='processing'").run(run.id);
    }).immediate();
    return { enabled: true, processed: 0, run_id: run.id, reason, ...details };
  }
  try {
    try {
      await (options.waitForTranslationDrain || waitForTranslationDrain)();
    } catch {
      // Keep evidence, hold, and queue position. Retry on the next worker pass.
      console.warn("[HLTV upstream] translation drain deferred", run.id);
      return defer("translation_drain_deferred");
    }
    if (registry.storage.freeBytes() < registry.minFreeBytes) throw new Error("insufficient_storage_headroom");
    if (process.platform === "linux" || options.readAvailableBytes) {
      const available = options.readAvailableBytes ? options.readAvailableBytes() :
        Number(/^MemAvailable:\s+(\d+)/m.exec(fs.readFileSync("/proc/meminfo", "utf8"))?.[1]) * 1024;
      const required = (options.memoryBytes || DEFAULT_MEMORY_BYTES) + MEMORY_RESERVE_BYTES;
      if (!Number.isFinite(available) || available < 0) throw new Error("insufficient_memory_headroom");
      if (available < required) return defer("memory_deferred", {
        available_mib: Math.floor(available / 1048576), required_mib: Math.ceil(required / 1048576)
      });
    }
    const release = activeRelease(options.root), demo = registry.get(run.demo_id);
    if (demo.file_status !== "available") throw new Error("demo_unavailable");
    const source = registry.storage.verify(demo);
    const previous = registry.db.prepare(`SELECT s.sha256,s.log_filename,s.log_round,s.source_hash,s.manifest_sha256
      FROM hltv_source_log_snapshots s JOIN hltv_upstream_run_sources rs ON rs.snapshot_sha256=s.sha256
      JOIN hltv_upstream_runs prior ON prior.id=rs.run_id WHERE s.demo_id=? ORDER BY rs.created_at DESC LIMIT 1`).get(demo.id);
    const cache = path.join(registry.storage.root, "cache");
    fs.mkdirSync(cache, { recursive: true, mode: 0o700 });
    if (fs.realpathSync(cache) !== cache) throw new Error("unsafe_cache_root");
    directory = path.join(cache, "ghosty-" + run.id); fs.mkdirSync(directory, { mode: 0o700 });
    registry.db.prepare("UPDATE hltv_upstream_runs SET upstream_sha=? WHERE id=?").run(release.sha, run.id);
    const timeoutSeconds = options.timeoutSeconds ?? 3600;
    const runStage = (stage, bin, args, input, stageSeconds=timeoutSeconds) => {
      if (require("../lib/background").live()) throw new Error("live_pickup");
      const command = sandboxCommand(bin, args, directory, options.memoryBytes, stageSeconds + 5);
      const unit = "noname-hltv-" + run.id + "-" + stage + ".service";
      return child(command.bin, ["--unit=" + unit, ...command.args], input, stageSeconds * 1000, stage, unit);
    };
    const decodeInput = {
      upstream_root: release.root, demo_path: source.path, demo_sha256: demo.sha256,
      max_demo_bytes: registry.storage.maxBytes, match_id: demo.match_id, map: demo.map, output_dir: directory,
      memory_bytes: options.memoryBytes || DEFAULT_MEMORY_BYTES, cpu_seconds: timeoutSeconds + 5,
    };
    const bridge = ["-I", path.join(__dirname,"upstream_bridge.py")];
    const heapMiB = Math.floor((options.memoryBytes || DEFAULT_MEMORY_BYTES) / 2097152);
    const collectPipes = options.statisticsEnabled && release.hasPipeTiming;
    if (collectPipes) {
      const decoded=await runStage("demo_decode",options.python,bridge,{...decodeInput,decode_only:true});
      if(decoded.status!=="decoded")throw new Error("invalid_upstream_output");
      if(decoded.export_version===18){
        let timings;
        try {
          const result=await runStage("pipe_timings",process.execPath,["--max-old-space-size="+heapMiB,
            path.join(__dirname,"upstream_statistics.js"),release.root,directory,"--pipes"],undefined,Math.min(90,timeoutSeconds));
          const file=path.join(directory,"pipe-timings.json");
          if(result.written!==true||fs.statSync(file).size>16777216)throw new Error("invalid_pipe_timing_output");
          timings=JSON.parse(fs.readFileSync(file,"utf8"));
          require("./playerStatistics").validatePipeTimings(timings);
        }catch(error){
            if (error.message === "live_pickup") throw error;
            console.error("[HLTV pipe timings]",run.id,error.message);
          timings={source:"web/pipe_timing.js:PipeTiming.build",status:"failed"};
        }
        registry.storage.verify(demo);
        require("./playerStatistics").storePipeTimings(registry,{runId:run.id,demo,upstreamSha:release.sha},timings);
      }
    }
    let logDir, logManifest, logResult, logCount, sourceSnapshotInput;
    if (previous) {
      const preserved = registry.sourceLogSnapshot(previous.sha256);
      const snapshotPath = path.join(directory, "preserved-source.log");
      fs.writeFileSync(snapshotPath, preserved.rawLog, { mode: 0o600, flag: "wx" });
      sourceSnapshotInput = { log_path: snapshotPath, log_filename: previous.log_filename, log_round: previous.log_round,
        sha256: previous.sha256, source_hash: previous.source_hash, manifest_sha256: previous.manifest_sha256 };
    } else ({ logDir, logManifest, logResult, logCount } = resolveParserLogs(options.logsRoot, demo.match_id));
    const matched = await runStage("demo_log_pairing", options.python, bridge, {
      ...decodeInput, pair_decoded:collectPipes,
      ...(sourceSnapshotInput ? { source_snapshot: sourceSnapshotInput } : { log_dir: logDir, log_manifest: logManifest, log_result: logResult }),
    });
    if (matched.status !== "matched") {
      const error = new Error(matched.status === "ambiguous" ? "ambiguous_log_pairing" : "no_verified_log_pairing");
      error.diagnostics = { upstream_sha: release.sha, candidates: matched.candidates, accepted_rounds: matched.accepted_rounds, log_count: logCount };
      throw error;
    }
    const estimate = await runStage("concussion_estimation", process.execPath, ["--max-old-space-size=" + heapMiB, path.join(__dirname, "upstream_conc.js"), release.root, directory]);
    JSON.parse(fs.readFileSync(path.join(directory,"source-manifest.json"),"utf8"));
    const sourceSnapshot=registry.preserveSourceLog({demoId:demo.id,runId:run.id,logFilename:matched.log_filename,logRound:matched.log_round,
      sourceHash:matched.source_hash,manifestSha256:matched.manifest_sha256,matchedLog:JSON.parse(fs.readFileSync(path.join(directory,"matched-log.json"),"utf8")),
      rawLog:fs.readFileSync(path.join(directory,"accepted-log.bin"))});
    let statistics;
    if(options.statisticsEnabled){
      const assets=new Storage(options.assetsRoot,{readonly:true,publicRoot:path.resolve(__dirname,"../../..")});
      await runStage("asset_conversion", options.python, ["-I", path.join(__dirname,"upstream_assets.py")],
        {upstream_root:release.root,assets_root:assets.root,output_dir:directory});
      await runStage("scanner", process.execPath, ["--max-old-space-size="+heapMiB,
        path.join(__dirname,"upstream_statistics.js"),release.root,directory,String(timeoutSeconds * 1000)]);
      const resultFile=path.join(directory,"statistics.json");
      if(fs.statSync(resultFile).size>16777216)throw new Error("statistics_result_too_large");
      statistics=JSON.parse(fs.readFileSync(resultFile,"utf8"));
    }
    const result = { ...estimate, upstream_sha: release.sha, source: "ghostile/goldsrc-hltv-tools", pairing: matched,
      source_snapshot_sha256:sourceSnapshot.sha256, source_revision:"immutable_registry_snapshot",
      demo_sha256: demo.sha256, match_id: demo.match_id, demo_id: demo.id, anomaly_detection: "not_implemented", viewer: "not_integrated" };
    const serialized = JSON.stringify(result);
    if (serialized.length > 2 * 1024 * 1024) throw new Error("result_too_large");
    registry.storage.verify(demo);
    registry.db.transaction(() => {
      const committed = registry.db.prepare("UPDATE hltv_upstream_runs SET status='complete',finished_at=?,result_json=?,error_code=NULL,diagnostic_json=?,analysis_disposition='completed' WHERE id=? AND status='processing'").run(Date.now(), serialized, JSON.stringify({code:"complete",stage:"complete",message:"Analysis completed.",retryable:false,next_action:"Review the stored result in context."}), run.id);
      if (committed.changes !== 1) throw new Error("upstream_run_lease_lost");
      if(statistics){
        const stored=require("./playerStatistics").storeStatistics(registry,{id:run.id,demo,upstream_sha:release.sha,pairing:matched},statistics);
        require("./concWindows").recordWindowCounts(registry,stored.id,statistics,estimate.windows);
        const aimReview={...options.aimReview,evidenceGapPoints:registry.getSettingNumber("aim_review:evidence_gap_points",options.aimReview.evidenceGapPoints)};
        require("./gapReview").evaluateGapReview(registry,{...stored,demo_id:demo.id,upstream_sha:release.sha,log_round:matched.log_round,
          groups:statistics.groups.map(group=>({...group,player_name:group.name}))},{...aimReview,enabled:options.gapReviewEnabled||options.aimReview?.alertsEnabled});
        const notification=analysisNotificationPayload({demo,run:{...run,status:"complete"},result:statistics,gapThreshold:aimReview.evidenceGapPoints});
        if(notification)registry.queueAnalysisNotification({runId:run.id,demo,payload:notification});
      }
      // This is an explicit reviewer request. Preserve originals until the
      // reviewer has inspected the result and deliberately releases the hold.
      registry.audit(demo.id, "upstream-worker", "upstream_complete", { run_id: run.id, upstream_sha: release.sha, log_round: matched.log_round, log_sha256: matched.log_sha256 });
    }).immediate();
    return { enabled: true, processed: 1, status: "complete", run_id: run.id };
  } catch (error) {
    if (error.message === "live_pickup") {
      console.info("[HLTV upstream] pickup started; requeued", run.id);
      return defer("live_pickup");
    }
    console.error("[HLTV upstream]", run.id, error.message,
      error.diagnostics?.limit ? JSON.stringify(error.diagnostics) : "");
    const known=["ambiguous_log_pairing","no_verified_log_pairing","insufficient_storage_headroom","insufficient_memory_headroom","missing_map_asset","missing_or_invalid_player_model","no_server_player_models","missing_private_asset","asset_checksum_mismatch","unsupported_upstream_scanner","upstream_scanner_incomplete","upstream_scanner_timeout","too_many_scanner_findings","statistics_input_too_large","upstream_resource_limit","source_log_revision_changed","demo_unfinalized_missing_directory","demo_is_not_hltv","demo_wrong_map","unsupported_demo","log_source_checksum_mismatch","invalid_log_manifest","missing_parser_log_manifest","missing_parser_result","log_match_identity","demo_checksum_mismatch","invalid_upstream_output"];
    const code=known.find(value=>error.message===value||error.message.includes("upstream_process_failed: "+value))||"upstream_failed";
    const diagnostic=diagnosticForError(error,code.includes("log")||code.includes("pairing")?"parser":code.includes("asset")||code.includes("model")?"assets":code.includes("scanner")?"scanner":"worker");
    registry.db.prepare("UPDATE hltv_upstream_runs SET status='failed',finished_at=?,error_code=?,result_json=?,diagnostic_json=?,analysis_disposition='pending' WHERE id=?").run(Date.now(), code, error.diagnostics ? JSON.stringify(error.diagnostics) : null, JSON.stringify(diagnostic), run.id);
    try { registry.queueAnalysisNotification({runId:run.id,demo:registry.get(run.demo_id),payload:analysisNotificationPayload({demo:registry.get(run.demo_id),run:{...run,status:"failed"},diagnostic})}); } catch (notificationError) { console.error("[HLTV upstream] failure notification deferred:",notificationError.message); }
    registry.audit(run.demo_id, "upstream-worker", "upstream_failed", { run_id: run.id, error_code: code, stage:diagnostic.stage });
    // Failure keeps the explicit hold for an administrator to inspect/release.
    return { enabled: true, processed: 1, status: "failed", run_id: run.id, error_code: code };
  } finally {
    clearInterval(heartbeat);
    releaseStatisticsLeases(registry);
    if (directory) {
      try { cleanupScratch(registry, run.id); } catch (error) { console.error("[HLTV upstream] scratch cleanup deferred:", error.message); }
    }
  }
}
module.exports = { DEFAULT_MEMORY_BYTES, DEFAULT_NODE_HEAP_MIB, MEMORY_RESERVE_BYTES, upstreamConfig, queueRun, runPending, child, reapScratch, sandboxCommand, resolveParserLogs, diagnosticForError, analysisNotificationPayload };
