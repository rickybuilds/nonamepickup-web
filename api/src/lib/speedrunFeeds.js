"use strict";

const render = require("./renderPublicRead");

// Only anonymous, fixed public GETs. Never add arbitrary incoming URLs to the cache.
module.exports = function speedrunFeeds(router, comparisons) {
  const entries = new Map();
  let timer, busy = false, stopped = false, activeUntil = Date.now() + 60_000;
  async function refresh() {
    if (busy || stopped || Date.now() > activeUntil) return;
    busy = true;
    try {
      for (const [url, item] of entries) if (item.until <= Date.now()) entries.delete(url);
      async function fill(url) {
        if (stopped) return;
        const body = await render(router, url);
        const bytes = Buffer.from(JSON.stringify(body));
        if (bytes.length <= 1024 * 1024 && (entries.has(url) || entries.size < 24)) {
          entries.set(url, { bytes, until: Date.now() + 30000 });
        }
        return body;
      }
      const summary = await fill("/summary");
      if (!summary || stopped) return;
      // Use the comparison service's own TTL and in-flight request sharing.
      await render(comparisons, "/summary").catch(() => {});
      await fill("/server-maps");
      await fill("/maps?limit=10&sort=name&with_records=1&paginated=1");
      const runners = await fill("/players?limit=50");
      for (const runner of (runners || []).slice(0, 6)) {
        if (/^[0-9]+$/.test(runner.discordId)) await fill("/players/" + runner.discordId).catch(() => {});
      }
      for (const run of (summary.recentRuns || []).filter(r => r.hasReplay).slice(0, 3)) {
        if (/^[0-9]+$/.test(run.runId)) await fill("/replay/run/" + run.runId).catch(() => {});
      }
    } catch (error) {
      console.warn("[speedrun-feeds]", error.message);
    } finally { busy = false; }
  }
  return {
    start() {
      void refresh();
      timer = setInterval(refresh, 25000);
      timer.unref();
    },
    serve(req, res, next) {
      if (req.method !== "GET" || req.path === "/health") return next();
      const idle = Date.now() > activeUntil;
      activeUntil = Date.now() + 120000;
      if (idle) void refresh();
      const item = entries.get(req.url);
      if (!item || Date.now() >= item.until) return next();
      res.set("X-Page-Snapshot", "prepared").set("Cache-Control", "no-store").type("json").send(item.bytes);
    },
    close() { stopped = true; clearInterval(timer); entries.clear(); }
  };
};
