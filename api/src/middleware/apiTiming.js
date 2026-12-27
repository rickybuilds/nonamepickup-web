"use strict";

const onHeaders = require("on-headers");
const { performance } = require("node:perf_hooks");

function apiTiming(req, res, next) {
  if (req.path === "/pickup-updates") return next();
  const start = performance.now();
  let headersMs;
  onHeaders(res, function () {
    headersMs = performance.now() - start;
    res.append("Server-Timing", "app;dur=" + headersMs.toFixed(2));
  });

  res.once("close", () => {
    const elapsed = performance.now() - start;
    const aborted = !res.writableFinished;
    const reportRefresh = res.getHeader("X-Analytics-Refresh") || res.getHeader("X-Defense-Refresh");
    const refreshFailed = reportRefresh === "failed";
    if (!aborted && elapsed < 100 && res.statusCode < 400 && !refreshFailed && process.env.API_TIMING_ALL !== "1") return;
    // Never write request URLs, identifiers, query values or credentials.
    console.log("[api-time]", JSON.stringify({
      method: req.method, route: req.route?.path ?? "unmatched",
      status: res.statusCode, aborted, headersMs: headersMs == null ? null : Number(headersMs.toFixed(2)),
      totalMs: Number(elapsed.toFixed(2)), overBudget: elapsed >= 100,
      ...(reportRefresh ? { reportRefresh } : {}),
      snapshot: res.getHeader("X-Page-Snapshot")
    }));
  });
  next();
}

module.exports = { apiTiming };
