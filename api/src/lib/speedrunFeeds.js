"use strict";

const gzip = require("node:util").promisify(require("node:zlib").gzip);
const render = require("./renderPublicRead");

// Only anonymous, fixed public GETs. Never add arbitrary incoming URLs to the cache.
module.exports = function speedrunFeeds(router, comparisons) {
  const entries = new Map();
  let timer, busy = false, stopped = false;
  async function refresh() {
    if (busy || stopped) return;
    busy = true;
    try {
      for (const [url, item] of entries) if (item.until <= Date.now()) entries.delete(url);
      async function fill(url) {
        if (stopped) return;
        const replay = url.startsWith("/replay/");
        const fixedRun = url.startsWith("/replay/run/");
        const existing = entries.get(url);
        if (fixedRun && existing?.until > Date.now() + 30000) return;
        const body = await render(router, url);
        const bytes = Buffer.from(JSON.stringify(body));
        if (bytes.length <= (replay ? 4 : 1) * 1024 * 1024 && (entries.has(url) || entries.size < 32)) {
          const compressed = bytes.length > 8192 ? await gzip(bytes, { level: 1 }) : null;
          const size = bytes.length + (compressed?.length || 0);
          let total = size;
          for (const [key, item] of entries) if (key !== url) total += item.size;
          if (!stopped && total <= 32 * 1024 * 1024) {
            entries.set(url, { bytes, compressed, size, until: Date.now() + (fixedRun ? 120000 : 30000) });
          }
        }
        return body;
      }
      const safeFill = url => fill(url).catch(error => { console.warn("[speedrun-feeds]", error.message); });
      const summary = await safeFill("/summary");
      if (stopped || !summary) return;
      // Use the comparison service's own TTL and in-flight request sharing.
      await render(comparisons, "/summary").catch(() => {});
      await safeFill("/server-maps");
      await safeFill("/recent");
      const records = await safeFill("/records?limit=100");
      const cards = await safeFill("/maps?limit=10&sort=name&with_records=1&paginated=1");
      const runners = await safeFill("/players?limit=50");
      for (const runner of (runners || []).slice(0, 6)) {
        if (/^[0-9]+$/.test(runner.discordId)) await fill("/players/" + runner.discordId).catch(() => {});
      }
      for (const run of (summary?.recentRuns || []).filter(r => r.hasReplay).slice(0, 3)) {
        if (/^[0-9]+$/.test(run.runId)) await fill("/replay/run/" + run.runId).catch(() => {});
      }
      // Recent runs can all be on one map. Include the record and map listings.
      // A record can change owners, so these replays use the short feed TTL.
      const maps = new Set([
        ...(summary.recentRuns || []), ...(Array.isArray(records) ? records : []), ...(cards?.items || [])
      ].map(row => row.map).filter(Boolean));
      for (const map of [...maps].slice(0, 3)) {
        if (map === "." || map === "..") continue;
        const name = encodeURIComponent(map);
        const detail = await safeFill("/maps/" + name);
        if (!detail) continue;
        await safeFill("/maps/" + name + "/progression");
        const record = detail.leaderboard?.find(row => row.hasReplay && row.classId && row.steamId);
        if (record) {
          await safeFill("/replay/" + name + "/" + encodeURIComponent(record.classId) + "/" +
            encodeURIComponent(record.steamId));
        }
      }
    } catch (error) {
      console.warn("[speedrun-feeds]", error.message);
    } finally { busy = false; }
  }
  return {
    start() {
      void refresh();
      timer = setInterval(refresh, 22000);
      timer.unref();
    },
    serve(req, res, next) {
      if (req.method !== "GET" || req.path === "/health") return next();
      const item = entries.get(req.url);
      if (!item || Date.now() >= item.until) return next();
      res.set("X-Page-Snapshot", "prepared").set("Cache-Control", "no-store").type("json");
      if (item.compressed) {
        res.vary("Accept-Encoding");
        if (req.acceptsEncodings("gzip", "identity") === "gzip") {
          return res.set("Content-Encoding", "gzip").send(item.compressed);
        }
      }
      res.send(item.bytes);
    },
    close() { stopped = true; clearInterval(timer); entries.clear(); }
  };
};
