"use strict";

// node scripts/timePages.js http://127.0.0.1:4000 [--v3 | --pages | --sample=3 | --all] [--site=https://host]
// With no flags retain the original 17 reads, or provide explicit API paths.
const { core, classic, preview, pages } = require("./pageCatalog");
const { createGunzip } = require("node:zlib");
const { performance } = require("node:perf_hooks");
const { setTimeout: sleep } = require("node:timers/promises");
const origin = new URL(process.argv[2]).origin;
const args = process.argv.slice(3);
const option = name => args.find(arg => arg.startsWith(name + "="))?.slice(name.length + 1);
const all = args.includes("--all");
const count = Number(option("--sample") ?? 3);
const root = args.includes("--root");
const v3 = root || args.includes("--v3");
const expanded = v3 || all || args.includes("--pages") || option("--sample") != null;
const site = option("--site") && new URL(option("--site")).origin;
const custom = args.filter(arg => !arg.startsWith("--"));
if (!Number.isInteger(count) || count < 1 || count > 100 ||
    args.some(x => x.startsWith("--") && !/^(--root|--v3|--pages|--all|--sample=\d+|--site=https?:\/\/.+)$/.test(x)) ||
    (expanded && custom.length) || (all && option("--sample") != null)) {
  throw new Error("Use --root, --v3, --pages, --sample=1..100, --all, or API paths. Optionally add --site=https://host");
}

const agents = new Map();
const ms = value => Number(value.toFixed(2));
const results = [];
const skipped = [];
let stopped = false;
function skip(group, reason) {
  skipped.push({ group, reason });
  console.log(JSON.stringify({ skipped: group, reason }));
}

// One socket per origin. Include connection, transfer and decompression.
// No redirects, credentials, preflight or unmeasured discovery requests.
function measure(url, html) {
  const transport = url.protocol === "https:" ? require("node:https") : require("node:http");
  if (!agents.has(url.origin)) agents.set(url.origin, new transport.Agent({ keepAlive: true, maxSockets: 1 }));
  return new Promise((resolve, reject) => {
    let connectMs = 0;
    const start = performance.now();
    const req = transport.get(url, {
      agent: agents.get(url.origin), headers: { "Accept-Encoding": "gzip" }, signal: AbortSignal.timeout(30000)
    }, async res => {
      const headersMs = performance.now() - start;
      const h = res.headers;
      try {
        const stream = h["content-encoding"] === "gzip" ? res.pipe(createGunzip()) : res;
        if (stream !== res) res.on("error", error => stream.destroy(error));
        const chunks = [];
        let bytes = 0;
        for await (const chunk of stream) {
          bytes += chunk.length;
          if (bytes > 64 * 1024 * 1024) {
            res.destroy();
            throw new Error("Response over 64 MiB");
          }
          if (!html) chunks.push(chunk);
        }
        const elapsed = performance.now() - start;
        let body;
        const type = h["content-type"] || "";
        if (!html && type.includes("json")) {
          try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch {}
        }
        const parsed = performance.now() - start;
        const ok = res.statusCode === 200 && (html ? bytes > 0 && type.includes("text/html")
          : body != null && typeof body === "object" && body.ok !== false);
        resolve({ body, remaining: Number(h["ratelimit-remaining"]), reset: Number(h["ratelimit-reset"]),
          metrics: {
            status: res.statusCode, ok, timing: h["server-timing"],
            snapshot: h["x-page-snapshot"] || h["x-defense-cache"] || h["x-analytics-cache"] || null,
            ageSeconds: h["x-defense-age"] ?? h["x-analytics-age"],
            refresh: h["x-defense-refresh"] ?? h["x-analytics-refresh"],
            reused: req.reusedSocket, connectMs, bytes, headersMs: ms(headersMs), totalMs: ms(elapsed),
            ...(html ? {} : { withJsonMs: ms(parsed) }),
            under10: ok && elapsed < 10, under100: ok && elapsed < 100
          }
        });
      } catch (error) { reject(error); }
    });
    req.on("socket", socket => {
      if (socket.connecting) socket.once(socket.encrypted ? "secureConnect" : "connect", () => {
        connectMs = ms(performance.now() - start);
      });
    });
    req.on("error", reject);
  });
}

const groups = new Set();
let nextTime = 0;
let failures = 0;
async function get(group, path, optional = [], html = false) {
  const url = new URL(html ? site + path : origin + "/api/" + path);
  if (!html && !url.pathname.startsWith("/api/")) throw new Error("Expected an API path");
  if (Date.now() < nextTime) await sleep(nextTime - Date.now());
  const label = html ? "HTML" : "API";
  const row = { kind: label, group, path, firstInGroup: !groups.has(group) };
  groups.add(group);
  try {
    const { body, metrics, remaining, reset } = await measure(url, html);
    Object.assign(row, metrics);
    if (optional.includes(row.status)) row.unavailable = true;
    if (Number.isFinite(remaining) && remaining < 12 && reset > 0) {
      nextTime = Date.now() + Math.min(reset + 1, 65) * 1000;
    }
    return row.ok ? body : undefined;
  } catch (error) {
    Object.assign(row, { ok: false, under100: false, under10: false, error: error.code || error.message });
  } finally {
    console.log(JSON.stringify(row));
    results.push(row);
    // Pace even requests that fail. Slow endpoints get extra recovery time.
    const delay = all ? 1000 : expanded || html ? 400 : 0;
    nextTime = Math.max(nextTime, Date.now() + Math.max(delay, Math.min(row.totalMs || 0, 3000)));
    failures = row.status >= 500 || row.error ? failures + 1 : 0;
  }
  return undefined;
}

async function request(...args) {
  const body = await get(...args);
  const last = results.at(-1);
  if (last.status === 429 || failures >= 3) {
    stopped = true;
    throw new Error("Stopped after rate limiting or three consecutive server/transport failures");
  }
  return body;
}

function report(kind) {
  const rows = results.filter(r => r.kind === kind);
  if (!rows.length) return;
  const good = rows.filter(r => r.ok).sort((a,b) => a.totalMs - b.totalMs);
  const failures = rows.filter(r => !r.ok && !r.unavailable);
  const slow = good.filter(r => !r.under100);
  const unavailable = rows.filter(r => r.unavailable);
  const first = rows.filter(r => r.firstInGroup);
  const summary = {
    summary: kind, attempted: rows.length, successful: good.length,
    under10: good.filter(r => r.under10).length, under100: good.length - slow.length,
    firstInGroup: first.length, firstUnder100: first.filter(r => r.under100).length,
    slow: slow.length, failed: failures.length, unavailable: unavailable.length,
    stale: rows.filter(r => r.snapshot === "STALE").length,
    skippedGroups: kind === "API" ? skipped.length : 0,
    p95Ms: good[Math.ceil(good.length * 0.95) - 1]?.totalMs, maxMs: good.at(-1)?.totalMs,
    stopped
  };
  console.log(JSON.stringify(summary));
  console.error(kind + " slowest successful requests:");
  for (const row of good.slice(-12).reverse()) console.error(row.totalMs + " ms", row.path);
  for (const row of [...failures, ...unavailable].slice(0, 20)) {
    console.error(row.unavailable ? "Unavailable" : "Failed", row.status || row.error, row.path);
  }
  if (slow.length || failures.length || !good.length) process.exitCode = 1;
}

async function run() {
  try {
    if (expanded || site) console.log(JSON.stringify({ started: new Date().toISOString(), v3, root, mode: all ? "all" : expanded ? "sample" : "paths",
      sample: expanded && !all ? count : undefined, html: Boolean(site) }));
    if (expanded) await pages({ get: request, skip, all, count, v3 });
    else for (const path of custom.length ? custom : core) await request(path, path);
    if (site) {
      const targets = root ? [["/", preview.filter(name => name !== "wrapped")]] : [["/", classic], ["/v3/", preview]];
      for (const [base, names] of targets) {
        if (v3 && !root && base === "/") continue;
        for (const name of names) {
          const path = base + (name === "index" ? "" : name + ".html");
          await request("HTML " + path, path, [401,403], true);
        }
      }
      if (!v3) for (const path of ["/ffl/", "/spelling/", "/spelling-invaders/"]) {
        await request("HTML " + path, path, [401,403,404], true);
      }
    }
  } catch (error) {
    stopped = true;
    throw error;
  } finally {
    for (const agent of agents.values()) agent.destroy();
    report("API");
    report("HTML");
  }
}
run().catch(error => { console.error(error.message); process.exitCode = 2; });
