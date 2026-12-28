"use strict";
const fs = require("fs"), path = require("path"), crypto = require("crypto"), zlib = require("zlib");
const Database = require("better-sqlite3");
const { Storage } = require("./storage");
const DAY = 86400000;
const OPEN = ["queued", "in_review", "escalated"];
// A failed/skipped statistics job is not an investigation. Only the exact
// machine-generated hold for a finished run may expire with a routine demo.
const finishedLease = `EXISTS (
  SELECT 1 FROM hltv_upstream_runs u
  WHERE u.demo_id=h.demo_id AND u.hold_id=h.id AND u.requested_by=h.created_by
    AND h.reason='Ghosty upstream analysis ' || u.id AND u.finished_at IS NOT NULL
    AND (u.status='failed' OR (u.status='complete' AND EXISTS (
      SELECT 1 FROM hltv_analysis_notifications n WHERE n.run_id=u.id AND n.outcome='completed_empty'
    )))
)`;
const routine = `(@manual=1 AND d.retention_class='normal' AND d.review_status='unreviewed'
  AND d.analysis_status IN ('unsupported','failed','complete'))`;

// Preview, claim and the final locked check use the same rules. A recovered
// recording and its original share investigation and active-work protection.
const retention = `
  d.file_status IN ('available','deleting') AND d.expires_at<=@now
  AND NOT EXISTS (
    SELECT 1 FROM hltv_demos p WHERE p.id IN (
      SELECT d.id
      UNION ALL SELECT original_demo_id FROM hltv_source_recoveries WHERE recovered_demo_id=d.id
      UNION ALL SELECT recovered_demo_id FROM hltv_source_recoveries WHERE original_demo_id=d.id
    ) AND (
      p.retention_class='evidence' OR p.review_status NOT IN ('unreviewed','dismissed')
      OR p.analysis_status IN ('pending','queued','processing','running')
      OR EXISTS (SELECT 1 FROM hltv_cases c WHERE c.demo_id=p.id AND c.status<>'dismissed')
      OR EXISTS (SELECT 1 FROM hltv_upstream_runs u WHERE u.demo_id=p.id AND u.status NOT IN ('complete','failed'))
      OR EXISTS (SELECT 1 FROM hltv_analysis_runs a WHERE a.demo_id=p.id AND a.status NOT IN ('complete','failed'))
      OR EXISTS (SELECT 1 FROM hltv_statistics_jobs j WHERE j.demo_id=p.id AND j.run_id IS NULL AND j.skip_reason IS NULL)
      OR EXISTS (SELECT 1 FROM hltv_holds h WHERE h.demo_id=p.id AND h.released_at IS NULL
        AND NOT (p.id=d.id AND ${routine} AND ${finishedLease}))
      OR (p.review_status='unreviewed' AND (
        EXISTS (SELECT 1 FROM hltv_gap_findings g WHERE g.demo_id=p.id)
        OR EXISTS (SELECT 1 FROM hltv_anomalies a WHERE a.demo_id=p.id)
        OR EXISTS (SELECT 1 FROM hltv_upstream_runs u JOIN hltv_analysis_notifications n ON n.run_id=u.id
          WHERE u.demo_id=p.id AND n.outcome='candidates_found')
      ))
    )
  )
  AND (${routine} OR (
    (d.analysis_status='complete' OR length(d.analysis_waiver)>0)
    AND NOT EXISTS (SELECT 1 FROM hltv_statistics_jobs j LEFT JOIN hltv_upstream_runs u ON u.id=j.run_id
      WHERE j.demo_id=d.id AND (j.skip_reason IS NOT NULL OR u.status='failed'))
    AND NOT EXISTS (SELECT 1 FROM hltv_upstream_runs u WHERE u.demo_id=d.id AND u.status='failed'
      AND COALESCE(u.analysis_disposition,'pending')<>'disposed')
  ))`;
const id = () => crypto.randomUUID();
const jsonValue = value => { try { return value == null ? null : JSON.parse(value); } catch { return null; } };
function text(value, max = 2000) {
  if (typeof value !== "string" || !value.trim() || value.length > max) throw new Error("Invalid text");
  return value.trim();
}
class Registry {
  constructor({ root, database, publicRoot, maxBytes, minFreeBytes = 10737418240, manualRetentionEnabled = false }) {
    this.storage = new Storage(root, { publicRoot, maxBytes }); this.minFreeBytes = minFreeBytes;
    this.manualRetentionEnabled = manualRetentionEnabled === true;
    if (!database || !path.isAbsolute(database)) throw new Error("Absolute HLTV database path required");
    if (publicRoot && (database === path.resolve(publicRoot) || require("./storage").inside(path.resolve(publicRoot), path.resolve(database)))) throw new Error("HLTV database cannot be public");
    this.db = new Database(database, { timeout: 10000 });
    this.db.pragma("journal_mode = WAL"); this.db.pragma("foreign_keys = ON"); this.db.pragma("synchronous = FULL");
    this.db.exec(fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8"));
    // Additive upgrades for registries created before analysis dispositions
    // and source snapshots existed. Never rebuild or replace the database.
    const columns = this.db.prepare("PRAGMA table_info(hltv_upstream_runs)").all().map(row => row.name);
    for (const [name, definition] of [["diagnostic_json", "TEXT"], ["analysis_disposition", "TEXT NOT NULL DEFAULT 'pending'"], ["source_snapshot_sha256", "TEXT"]]) {
      if (!columns.includes(name)) this.db.exec(`ALTER TABLE hltv_upstream_runs ADD COLUMN ${name} ${definition}`);
    }
    if (this.db.prepare("SELECT MAX(version) AS v FROM hltv_schema").get().v !== 1) throw new Error("Unsupported HLTV schema");
  }
  close() { this.db.close(); }
  getSettingNumber(key, fallback) {
    const row = this.db.prepare("SELECT value FROM hltv_settings WHERE key=?").get(key);
    const value = Number(row?.value);
    return Number.isFinite(value) ? value : fallback;
  }
  setSettingNumber(key, value) {
    this.db.prepare("INSERT INTO hltv_settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at").run(key, String(value), Date.now());
  }
  audit(demo, actor, action, details) { this.db.prepare("INSERT INTO hltv_audit(demo_id,actor,action,details,created_at) VALUES(?,?,?,?,?)").run(demo, actor, action, JSON.stringify(details), Date.now()); }
  alert(demo, kind) { const alertId=id(); this.db.prepare("INSERT INTO hltv_alerts(id,demo_id,kind,created_at) VALUES(?,?,?,?)").run(alertId, demo, kind, Date.now()); return alertId; }
  queueAnalysisNotification({runId,demo,payload}) {
    if (!/^[a-f0-9-]{36}$/.test(runId||"") || !demo?.id || !payload || !["completed_empty","candidates_found","failed"].includes(payload.outcome)) throw new Error("invalid_analysis_notification");
    const serialized=JSON.stringify(payload);if(serialized.length>500000)throw new Error("analysis_notification_too_large");
    return this.db.transaction(()=>{
      const existing=this.db.prepare("SELECT alert_id FROM hltv_analysis_notifications WHERE run_id=?").get(runId);
      if(existing)return {alertId:existing.alert_id,duplicate:true};
      const alertId=this.alert(demo.id,payload.outcome==="failed"?"hltv_analysis_failed":payload.outcome==="candidates_found"?"hltv_analysis_candidates":"hltv_analysis_complete");
      this.db.prepare("INSERT INTO hltv_analysis_notifications(alert_id,run_id,outcome,data_json,created_at) VALUES(?,?,?,?,?)").run(alertId,runId,payload.outcome,serialized,Date.now());
      return {alertId,duplicate:false};
    }).immediate();
  }
  preserveSourceLog({demoId,runId,logFilename,logRound,sourceHash,manifestSha256,matchedLog,rawLog}) {
    if (!Buffer.isBuffer(rawLog) || !rawLog.length || !/^[a-f0-9]{64}$/.test(sourceHash || "") || !/^[a-f0-9]{64}$/.test(manifestSha256 || "") || !Number.isInteger(logRound) || logRound < 1 || logRound > 2) throw new Error("invalid_source_log_snapshot");
    const sha256=crypto.createHash("sha256").update(rawLog).digest("hex"),serialized=JSON.stringify(matchedLog);
    const alignmentHash = crypto.createHash("sha256").update(serialized).digest("hex");
    return this.db.transaction(()=>{
      const existing=this.db.prepare("SELECT sha256,source_hash,manifest_sha256,matched_log_json,raw_log_gzip FROM hltv_source_log_snapshots WHERE sha256=?").get(sha256);
      if (existing) {
        const changed = [];
        if (existing.source_hash !== sourceHash) changed.push("source_hash");
        if (existing.manifest_sha256 !== manifestSha256) changed.push("manifest_sha256");
        if (!zlib.gunzipSync(existing.raw_log_gzip).equals(rawLog)) changed.push("raw_log_bytes");
        if (changed.length) throw new Error("immutable_source_log: " + changed.join(", "));
      }
      const linked = this.db.prepare("SELECT snapshot_sha256 FROM hltv_upstream_run_sources WHERE run_id=?").get(runId);
      if (linked && linked.snapshot_sha256 !== sha256) throw new Error("immutable_run_source_log");
      const previousAlignment = this.db.prepare("SELECT alignment_sha256 FROM hltv_upstream_run_alignments WHERE run_id=?").get(runId);
      if (previousAlignment && previousAlignment.alignment_sha256 !== alignmentHash) throw new Error("immutable_run_alignment");
      if(!existing)this.db.prepare("INSERT INTO hltv_source_log_snapshots(sha256,demo_id,log_filename,log_round,source_hash,manifest_sha256,matched_log_json,raw_log_gzip,created_at) VALUES(?,?,?,?,?,?,?,?,?)").run(sha256,demoId,logFilename,logRound,sourceHash,manifestSha256,serialized,zlib.gzipSync(rawLog,{level:1}),Date.now());
      this.db.prepare("INSERT OR IGNORE INTO hltv_upstream_run_sources(run_id,snapshot_sha256,created_at) VALUES(?,?,?)").run(runId,sha256,Date.now());
      // Null payload reuses the alignment already in the immutable snapshot.
      const alignmentGzip = existing && existing.matched_log_json !== serialized && !previousAlignment
        ? zlib.gzipSync(serialized, { level: 1 }) : null;
      this.db.prepare("INSERT OR IGNORE INTO hltv_upstream_run_alignments(run_id,alignment_sha256,alignment_gzip) VALUES(?,?,?)")
        .run(runId, alignmentHash, alignmentGzip);
      this.db.prepare("UPDATE hltv_upstream_runs SET source_snapshot_sha256=? WHERE id=?").run(sha256,runId);
      return {sha256};
    }).immediate();
  }
  sourceLogSnapshot(sha256) {
    const row=this.db.prepare("SELECT * FROM hltv_source_log_snapshots WHERE sha256=?").get(sha256);
    if(!row)throw new Error("source_log_snapshot_not_found");
    return {...row,matchedLog:JSON.parse(row.matched_log_json),rawLog:zlib.gunzipSync(row.raw_log_gzip)};
  }
  get(demoId) { const d = this.db.prepare("SELECT * FROM hltv_demos WHERE id=?").get(demoId); if (!d) throw new Error("Demo not found"); return d; }
  recoverFinalizedSource(originalId,input,actor) { return require("./sourceRecovery").recoverFinalizedSource(this,originalId,input,actor); }
  ingest(manifest) {
    if (manifest.version !== 1 || !Array.isArray(manifest.demos) || manifest.demos.length > 100) throw new Error("Invalid manifest");
    const match = text(manifest.match_id, 100), server = text(manifest.server, 100);
    return manifest.demos.map(input => {
      const file = this.storage.inspect(input.storage_key);
      const at = Number(input.recorded_at);
      if (!Number.isSafeInteger(at) || at < 1 || at > Date.now() + DAY) throw new Error("Invalid recording date");
      return this.db.transaction(() => {
        const existing = this.db.prepare("SELECT * FROM hltv_demos WHERE match_id=? AND server=? AND sha256=?").get(match, server, file.sha256);
        const owner = this.db.prepare("SELECT id AS demo_id FROM hltv_demos WHERE storage_key=? UNION ALL SELECT demo_id FROM hltv_copies WHERE storage_key=?").all(input.storage_key, input.storage_key);
        if (owner.some(row => row.demo_id !== existing?.id)) throw new Error("Storage key already owned by another demo");
        if (existing) {
          if (existing.file_status === "deleted") {
            this.db.prepare("DELETE FROM hltv_copies WHERE storage_key=? AND demo_id=?").run(input.storage_key, existing.id);
            this.db.prepare("UPDATE hltv_demos SET storage_key=?,file_status='available',deleted_at=NULL,analysis_status='unsupported',analysis_waiver=NULL,last_error=NULL WHERE id=?").run(input.storage_key, existing.id);
            this.audit(existing.id, "ingestion", "recording_restored", { sha256: file.sha256 });
            return this.get(existing.id);
          }
          if (existing.storage_key !== input.storage_key) {
            this.db.prepare("INSERT INTO hltv_copies(storage_key,demo_id,size_bytes) VALUES(?,?,?) ON CONFLICT(storage_key) DO UPDATE SET deleted_at=NULL").run(input.storage_key, existing.id, file.size);
            this.audit(existing.id, "ingestion", "duplicate_file_registered", { sha256: file.sha256 });
          }
          return existing;
        }
        const demoId = id(), days = this.db.prepare("SELECT days FROM hltv_policy WHERE class='normal'").get().days;
        this.db.prepare(`INSERT INTO hltv_demos(id,match_id,round_id,server,map,storage_key,filename,size_bytes,sha256,recorded_at,ingested_at,expires_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(demoId, match, input.round_id == null ? null : text(String(input.round_id), 100), server,
          manifest.map == null ? null : text(manifest.map, 100), input.storage_key, text(input.filename, 255), file.size, file.sha256, at, Date.now(), at + days * DAY);
        this.audit(demoId, "ingestion", "registered", { sha256: file.sha256 });
        return this.get(demoId);
      }).immediate();
    });
  }
  list({ status, search, priority:priorityFilter, analysis:analysisFilter, offset = 0, limit = 50 } = {}) {
    // One visible row per current recording; the original case remains actionable.
    const rank=alias=>"CASE "+alias+".status WHEN 'escalated' THEN 0 WHEN 'in_review' THEN 1 WHEN 'queued' THEN 2 ELSE 3 END";
    const preferOld="oc.id IS NOT NULL AND (c.id IS NULL OR "+rank('oc')+"<"+rank('c')+")";
    const state="CASE WHEN "+preferOld+" THEN o.review_status ELSE d.review_status END";
    const priority="CASE WHEN "+preferOld+" THEN oc.priority ELSE c.priority END";
    return this.db.prepare(`SELECT d.*,${state} AS review_status,${priority} AS priority,
      CASE WHEN ${preferOld} THEN oc.assigned_to ELSE c.assigned_to END AS assigned_to,
      CASE WHEN ${preferOld} THEN oc.source ELSE c.source END AS source,
      (SELECT COUNT(*) FROM hltv_holds h WHERE h.demo_id IN(d.id,o.id) AND h.released_at IS NULL) AS active_holds,
      (SELECT status FROM hltv_upstream_runs u WHERE u.demo_id=d.id ORDER BY created_at DESC,id DESC LIMIT 1) AS upstream_status,
      COALESCE(
        (SELECT s.log_round FROM hltv_upstream_runs r
          JOIN hltv_upstream_run_sources rs ON rs.run_id=r.id
          JOIN hltv_source_log_snapshots s ON s.sha256=rs.snapshot_sha256
          WHERE r.demo_id=d.id AND r.status='complete' ORDER BY r.created_at DESC,r.id DESC LIMIT 1),
        (SELECT st.log_round FROM hltv_statistics_observations st WHERE st.demo_id=d.id ORDER BY st.created_at DESC,st.id DESC LIMIT 1)
      ) AS log_round,
      (SELECT COUNT(*) FROM hltv_anomalies a WHERE a.demo_id=d.id) AS anomaly_count
      FROM hltv_demos d LEFT JOIN hltv_cases c ON c.demo_id=d.id
      LEFT JOIN hltv_source_recoveries rc ON rc.recovered_demo_id=d.id
      LEFT JOIN hltv_demos o ON o.id=rc.original_demo_id LEFT JOIN hltv_cases oc ON oc.demo_id=o.id
      WHERE NOT EXISTS(SELECT 1 FROM hltv_source_recoveries old WHERE old.original_demo_id=d.id)
      AND (? IS NULL OR ${state}=?) AND (? IS NULL OR d.match_id LIKE ? OR d.map LIKE ?)
      AND (? IS NULL OR ${priority}=?)
      AND (? IS NULL OR (SELECT status FROM hltv_upstream_runs u WHERE u.demo_id=d.id ORDER BY created_at DESC,id DESC LIMIT 1)=?
        OR (?='not_analyzed' AND NOT EXISTS(SELECT 1 FROM hltv_upstream_runs u WHERE u.demo_id=d.id))
        OR (?='missing_assets' AND (SELECT error_code FROM hltv_upstream_runs u WHERE u.demo_id=d.id ORDER BY created_at DESC,id DESC LIMIT 1) IN ('missing_map_asset','missing_private_asset','missing_or_invalid_player_model','no_server_player_models','asset_checksum_mismatch')))
      ORDER BY CASE ${priority} WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,d.recorded_at DESC LIMIT ? OFFSET ?`)
      .all(status || null, status || null, search || null, `%${search || ""}%`, `%${search || ""}%`,priorityFilter||null,priorityFilter||null,analysisFilter||null,analysisFilter||null,analysisFilter||null,analysisFilter||null,Math.max(1, Math.min(100, Number(limit) || 50)), Math.max(0, Number(offset) || 0));
  }
  detail(demoId) {
    const recoveredFrom=this.db.prepare("SELECT original_demo_id,source_filename FROM hltv_source_recoveries WHERE recovered_demo_id=?").get(demoId)||null;
    const originalId=recoveredFrom?.original_demo_id||demoId;
    const review=this.db.prepare("SELECT * FROM hltv_cases WHERE demo_id IN(?,?) ORDER BY CASE status WHEN 'escalated' THEN 0 WHEN 'in_review' THEN 1 WHEN 'queued' THEN 2 ELSE 3 END,CASE WHEN demo_id=? THEN 0 ELSE 1 END LIMIT 1").get(demoId,originalId,demoId)||null;
    return { ...this.get(demoId), case:review,review_demo_id:review?.demo_id||demoId,
      ...(review?{review_status:review.status}:{}),
      recovered_source:this.db.prepare("SELECT recovered_demo_id,run_id FROM hltv_source_recoveries WHERE original_demo_id=?").get(demoId)||null,
      recovered_from:recoveredFrom,
      holds: this.db.prepare("SELECT * FROM hltv_holds WHERE demo_id IN(?,?) AND released_at IS NULL").all(demoId,originalId),
      notes: this.db.prepare("SELECT * FROM hltv_notes WHERE demo_id IN(?,?) ORDER BY created_at").all(demoId,originalId),
      anomalies: this.db.prepare("SELECT * FROM hltv_anomalies WHERE demo_id=? ORDER BY start_tick").all(demoId),
      gap_findings:this.db.prepare("SELECT id,created_at,data_json FROM hltv_gap_findings WHERE demo_id=? ORDER BY created_at,id").all(demoId),
      aim_markers:this.db.prepare("SELECT id,created_at,data_json FROM hltv_aim_markers WHERE demo_id=? ORDER BY created_at,id").all(demoId),
      runs: this.db.prepare("SELECT * FROM hltv_analysis_runs WHERE demo_id=? ORDER BY started_at DESC LIMIT 50").all(demoId),
      upstream_runs: this.db.prepare("SELECT id,status,created_at,started_at,finished_at,upstream_sha,error_code,diagnostic_json,analysis_disposition,source_snapshot_sha256,result_json FROM hltv_upstream_runs WHERE demo_id=? ORDER BY created_at DESC,id DESC LIMIT 1").all(demoId).map(run=>({...run,diagnostic:jsonValue(run.diagnostic_json)})),
      audit: this.db.prepare("SELECT * FROM hltv_audit WHERE demo_id IN(?,?) ORDER BY id DESC LIMIT 200").all(demoId,originalId) };
  }
  hold(demoId, reason, actor) { const holdId = id(); this.db.prepare("INSERT INTO hltv_holds(id,demo_id,reason,created_by,created_at) VALUES(?,?,?,?,?)").run(holdId, demoId, reason, actor, Date.now()); return holdId; }
  openCase(demoId, source, priority, actor, reason) {
    this.db.prepare(`INSERT INTO hltv_cases(id,demo_id,source,status,priority,opened_by,opened_at) VALUES(?,?,?,'queued',?,?,?)
      ON CONFLICT(demo_id) DO UPDATE SET status='queued',priority=excluded.priority,closed_at=NULL,decision_reason=NULL`).run(id(), demoId, source, priority, actor, Date.now());
    this.db.prepare("UPDATE hltv_demos SET review_status='queued' WHERE id=?").run(demoId);
    this.hold(demoId, reason, actor); this.alert(demoId, source === "admin" ? "manual_flag" : "player_report");
  }
  action(demoId, action, data, actor) {
    return this.db.transaction(() => {
      const d = this.get(demoId);
      if (["deleted", "missing", "quarantined"].includes(d.file_status)) throw new Error("Demo unavailable; reconcile storage before changing review");
      // A hold can cancel a claimed deletion between its two transactions.
      // If unlink already happened, never pretend the missing bytes are held.
      if (d.file_status === "deleting") {
        this.storage.resolve(d.storage_key);
        this.db.prepare("UPDATE hltv_demos SET file_status='available' WHERE id=?").run(demoId);
      }
      const reason = ["flag", "report", "hold", "evidence", "release-hold", "status", "extend", "waive-analysis", "analysis-disposition", "reassign", "unclaim"].includes(action) ? text(data.reason) : null;
      switch (action) {
        case "flag": case "report": {
          const priority = data.priority || "high";
          if (!["low", "medium", "high"].includes(priority)) throw new Error("Invalid priority");
          if (OPEN.includes(d.review_status)) throw new Error("Demo already in review; add a hold or note");
          this.openCase(demoId, action === "report" ? "player_report" : "admin", priority, actor, reason);
          const days = this.db.prepare("SELECT days FROM hltv_policy WHERE class=?").get(priority).days;
          this.db.prepare("UPDATE hltv_demos SET retention_class=CASE WHEN retention_class='evidence' THEN retention_class ELSE ? END,expires_at=MAX(expires_at,?) WHERE id=?").run(priority, Date.now() + days * DAY, demoId); break;
        }
        case "hold": this.hold(demoId, reason, actor); break;
        case "evidence": this.storage.verify(d); this.hold(demoId, reason, actor); this.db.prepare("UPDATE hltv_demos SET retention_class='evidence' WHERE id=?").run(demoId); break;
        case "release-hold": {
          if (d.retention_class === "evidence") throw new Error("Evidence holds cannot be released by this interface");
          const changed = this.db.prepare("UPDATE hltv_holds SET released_at=?,released_by=?,release_reason=? WHERE id=? AND demo_id=? AND released_at IS NULL").run(Date.now(), actor, reason, text(data.hold_id, 100), demoId);
          if (!changed.changes) throw new Error("Active hold not found"); break;
        }
        case "claim": {
          if (!OPEN.includes(d.review_status)) throw new Error("Open a case first");
          const c = this.db.prepare("SELECT assigned_to FROM hltv_cases WHERE demo_id=?").get(demoId);
          if (c.assigned_to && c.assigned_to !== actor) throw new Error("Case already assigned");
          this.db.prepare("UPDATE hltv_cases SET assigned_to=?,status='in_review' WHERE demo_id=?").run(actor, demoId);
          this.db.prepare("UPDATE hltv_demos SET review_status='in_review' WHERE id=?").run(demoId); break;
        }
        case "reassign": {
          if (!OPEN.includes(d.review_status)) throw new Error("Open a case first");
          const assignee = text(data.assignee, 100);
          if (!this.db.prepare("UPDATE hltv_cases SET assigned_to=?,status='in_review' WHERE demo_id=?").run(assignee, demoId).changes) throw new Error("Open a case first");
          this.db.prepare("UPDATE hltv_demos SET review_status='in_review' WHERE id=?").run(demoId); break;
        }
        case "unclaim": {
          if (!this.db.prepare("UPDATE hltv_cases SET assigned_to=NULL,status='queued' WHERE demo_id=?").run(demoId).changes) throw new Error("Open a case first");
          this.db.prepare("UPDATE hltv_demos SET review_status='queued' WHERE id=?").run(demoId); break;
        }
        case "status": {
          if (!["queued", "in_review", "dismissed", "confirmed", "escalated"].includes(data.status)) throw new Error("Invalid review status");
          if (!this.db.prepare("SELECT 1 FROM hltv_cases WHERE demo_id=?").get(demoId)) throw new Error("Open a case first");
          if (data.status === "confirmed") { this.storage.verify(d); this.hold(demoId, "Confirmed evidence: " + reason, actor); this.db.prepare("UPDATE hltv_demos SET retention_class='evidence' WHERE id=?").run(demoId); }
          this.db.prepare("UPDATE hltv_cases SET status=?,closed_at=?,decision_reason=? WHERE demo_id=?").run(data.status, OPEN.includes(data.status) ? null : Date.now(), reason, demoId);
          this.db.prepare("UPDATE hltv_demos SET review_status=? WHERE id=?").run(data.status, demoId); break;
        }
        case "note": {
          if (data.tick != null && (!Number.isSafeInteger(data.tick) || data.tick < 0)) throw new Error("Invalid tick");
          this.db.prepare("INSERT INTO hltv_notes(id,demo_id,author,note,tick,created_at) VALUES(?,?,?,?,?,?)").run(id(), demoId, actor, text(data.note, 4000), data.tick ?? null, Date.now()); break;
        }
        case "extend": {
          if (!Number.isSafeInteger(data.days) || data.days < 1 || data.days > 3650) throw new Error("Invalid retention days");
          this.db.prepare("UPDATE hltv_demos SET expires_at=MAX(expires_at,?)+? WHERE id=?").run(Date.now(), data.days * DAY, demoId); break;
        }
        case "waive-analysis": this.db.prepare("UPDATE hltv_demos SET analysis_waiver=? WHERE id=?").run(reason, demoId); break;
        case "analysis-disposition": {
          if (data.status !== "disposed") throw new Error("Invalid analysis disposition");
          const run = this.db.prepare("SELECT id,status,analysis_disposition FROM hltv_upstream_runs WHERE demo_id=? ORDER BY created_at DESC,id DESC LIMIT 1").get(demoId);
          if (!run || !["failed"].includes(run.status)) throw new Error("Only a failed analysis can be disposed");
          this.db.prepare("UPDATE hltv_upstream_runs SET analysis_disposition='disposed' WHERE id=?").run(run.id);
          this.audit(demoId, actor, "analysis_disposition", { run_id: run.id, status: "disposed", reason });
          break;
        }
        case "policy": {
          if (!["normal", "low", "medium", "high"].includes(data.class) || !Number.isSafeInteger(data.days) || data.days < 1 || data.days > 3650) throw new Error("Invalid policy");
          this.db.prepare("UPDATE hltv_policy SET days=? WHERE class=?").run(data.days, data.class); break;
        }
        default: throw new Error("Unknown review action");
      }
      this.audit(demoId, actor, action, { before: { review_status: d.review_status, retention_class: d.retention_class, expires_at: d.expires_at }, ...data });
      return this.detail(demoId);
    }).immediate();
  }
  eligible(d, now) {
    return Boolean(this.db.prepare(`SELECT 1 FROM hltv_demos d WHERE d.id=@id AND ${retention}`)
      .get({ id: d.id, now, manual: Number(this.manualRetentionEnabled) }));
  }
  retireProcessingHolds(demoId, now, actor) {
    const changed = this.db.prepare(`UPDATE hltv_holds AS h SET released_at=?,released_by=?,
      release_reason='Routine retention expired after analysis finished'
      WHERE h.demo_id=? AND h.released_at IS NULL AND ${finishedLease}`).run(now, actor, demoId);
    if (changed.changes) this.audit(demoId, actor, "expired_analysis_holds", { count: changed.changes });
  }
  cleanup({ enabled = false, dryRun = true, now = Date.now(), actor = "cleanup", verifyFiles = true, shouldStop } = {}) {
    if (!verifyFiles && enabled && !dryRun) throw new Error("File verification required for deletion");
    const retentionMode = this.manualRetentionEnabled ? "manual_review" : "require_analysis";
    const result = { dry_run: dryRun || !enabled, files_verified: verifyFiles, retention_mode: retentionMode, eligible: 0, deleted: 0, errors: [], ids: [] };
    const candidates = this.db.prepare(`SELECT d.id FROM hltv_demos d WHERE ${retention}
      ORDER BY d.last_error IS NOT NULL,d.expires_at,d.id`)
      .all({ now, manual: Number(this.manualRetentionEnabled) });
    // Rotate past persistent verification errors so they cannot starve later files.
    const offset = result.dry_run || !this.lastCleanupId ? 0 :
      candidates.findIndex(item => item.id === this.lastCleanupId) + 1;
    for (let i = 0; i < Math.min(100, candidates.length); i++) {
      if (shouldStop?.()) break;
      const candidate = candidates[(offset + i) % candidates.length];
      if (!result.dry_run) this.lastCleanupId = candidate.id;
      if (enabled && !dryRun) this.db.transaction(() => {
        const d = this.get(candidate.id);
        if (d.file_status !== "available" || !this.eligible(d, now)) return;
        try {
          // Verify existence before recording intent; pre-existing missing files
          // must never be reconciled as successful retention deletions.
          this.storage.resolve(d.storage_key);
          this.db.prepare("UPDATE hltv_demos SET file_status='deleting' WHERE id=?").run(d.id);
          this.audit(d.id, actor, "deletion_claimed", { sha256: d.sha256, retention_mode: retentionMode });
        } catch (error) {
          this.db.prepare("UPDATE hltv_demos SET last_error=? WHERE id=?").run(error.message, d.id);
          result.errors.push({ id: d.id, error: error.message });
        }
      }).immediate();
      this.db.transaction(() => {
      const d = this.get(candidate.id);
      if (!this.eligible(d, now)) {
        if (d.file_status === "deleting") {
          this.db.prepare("UPDATE hltv_demos SET file_status='available' WHERE id=?").run(d.id);
          this.audit(d.id, actor, "deletion_cancelled", {});
        }
        return;
      }
      if (enabled && !dryRun && d.file_status !== "deleting") return;
      if (!verifyFiles) { result.eligible++; result.ids.push(d.id); return; }
      try {
        let file;
        const copies = this.db.prepare("SELECT * FROM hltv_copies WHERE demo_id=? AND deleted_at IS NULL").all(d.id);
        const verifiedCopies = [];
        for (const copy of copies) {
          try { verifiedCopies.push({ copy, file: this.storage.verify({ ...d, storage_key: copy.storage_key, size_bytes: copy.size_bytes }) }); }
          catch (error) { if (!(d.file_status === "deleting" && error.code === "ENOENT")) throw error; }
        }
        try { file = this.storage.verify(d); } catch (error) {
          // Recovery after a committed 'deleting' marker and completed unlink.
          if (d.file_status === "deleting" && error.code === "ENOENT" && enabled && !dryRun) {
            for (const copy of verifiedCopies) fs.unlinkSync(copy.file.path);
            this.db.prepare("UPDATE hltv_copies SET deleted_at=? WHERE demo_id=? AND deleted_at IS NULL").run(now, d.id);
            this.db.prepare("UPDATE hltv_demos SET file_status='deleted',deleted_at=? WHERE id=?").run(now, d.id);
            this.retireProcessingHolds(d.id, now, actor);
            this.audit(d.id, actor, "deletion_reconciled", {}); return;
          }
          throw error;
        }
        result.eligible++; result.ids.push(d.id);
        if (!enabled || dryRun) return;
        // IMMEDIATE writer lock stays held through unlink: holds/case writes cannot interleave.
        const named = fs.lstatSync(this.storage.resolve(d.storage_key));
        if (named.ino !== file.ino || named.dev !== file.dev || !this.eligible(this.get(d.id), now)) throw new Error("Deletion identity changed");
        for (const copy of verifiedCopies) fs.unlinkSync(copy.file.path);
        this.db.prepare("UPDATE hltv_copies SET deleted_at=? WHERE demo_id=? AND deleted_at IS NULL").run(now, d.id);
        fs.unlinkSync(file.path);
        this.db.prepare("UPDATE hltv_demos SET file_status='deleted',deleted_at=?,last_error=NULL WHERE id=?").run(now, d.id);
        this.retireProcessingHolds(d.id, now, actor);
        this.audit(d.id, actor, "deleted", { sha256: d.sha256, retention_mode: retentionMode }); result.deleted++;
      } catch (error) {
        this.db.prepare("UPDATE hltv_demos SET last_error=? WHERE id=?").run(error.message, d.id);
        result.errors.push({ id: d.id, error: error.message });
      }
      }).immediate();
    }
    return result;
  }
  summary() {
    const totals = this.db.prepare(`SELECT COUNT(*) AS demos,COALESCE(SUM(CASE WHEN file_status='available' THEN size_bytes ELSE 0 END),0) AS available_bytes,
      SUM(CASE WHEN file_status IN ('available','deleting') AND
        (analysis_status IN ('pending','queued','processing','running')
         OR EXISTS(SELECT 1 FROM hltv_upstream_runs u WHERE u.demo_id=d.id AND u.status IN ('queued','processing'))
         OR (analysis_status!='complete' AND analysis_waiver IS NULL AND NOT ${routine}))
        THEN 1 ELSE 0 END) AS analysis_blocked,
      SUM(CASE WHEN review_status IN ('queued','in_review','escalated') THEN 1 ELSE 0 END) AS open_reviews,
      (SELECT COUNT(*) FROM hltv_cases c WHERE c.priority='high' AND c.status IN ('queued','in_review','escalated')) AS high_priority_reviews FROM hltv_demos d`).get({ manual: Number(this.manualRetentionEnabled) });
    const free = this.storage.freeBytes();
    const copyBytes = this.db.prepare("SELECT COALESCE(SUM(size_bytes),0) AS n FROM hltv_copies WHERE deleted_at IS NULL").get().n;
    return { ...totals, current_demos:this.db.prepare("SELECT COUNT(*) AS n FROM hltv_demos d WHERE NOT EXISTS(SELECT 1 FROM hltv_source_recoveries c WHERE c.original_demo_id=d.id)").get().n, available_bytes: totals.available_bytes + copyBytes, duplicate_bytes: copyBytes, free_bytes: free, low_disk: free < this.minFreeBytes,
      protected_bytes: this.db.prepare("SELECT COALESCE(SUM(size_bytes + (SELECT COALESCE(SUM(c.size_bytes),0) FROM hltv_copies c WHERE c.demo_id=d.id AND c.deleted_at IS NULL)),0) AS n FROM hltv_demos d WHERE file_status IN ('available','deleting') AND (retention_class='evidence' OR EXISTS(SELECT 1 FROM hltv_holds h WHERE h.demo_id=d.id AND released_at IS NULL))").get().n,
      failed_manifests: this.db.prepare("SELECT COUNT(*) AS n FROM hltv_manifests WHERE status='failed'").get().n,
      stalled_alerts: this.db.prepare("SELECT COUNT(*) AS n FROM hltv_alerts WHERE sent_at IS NULL AND attempts>=12 AND id NOT IN(SELECT alert_id FROM hltv_alert_suppressions)").get().n,
      pending_alerts: this.db.prepare("SELECT COUNT(*) AS n FROM hltv_alerts WHERE sent_at IS NULL AND id NOT IN(SELECT alert_id FROM hltv_alert_suppressions)").get().n,
      policy: this.db.prepare("SELECT * FROM hltv_policy").all(),
      retention_mode: this.manualRetentionEnabled ? "manual_review" : "require_analysis",
      analyzer: "not_integrated", viewer: "not_integrated" };
  }
}
module.exports = { Registry, DAY, text };
