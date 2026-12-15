"use strict";

const compression = require("compression");
const { reportsFor, reportHeaders, coldWait } = require("../lib/reportCache");

// Keep report creation lazy. Both routers can use a supplied cache or
// share the existing file-backed cache for this database.
function registerReport(
  router,
  path,
  { db, reports, sendError, logRouteError },
  { kind, prefix, warming, args, render = (req, res, body) => res.send(body) },
) {
  router.get(path, compression({ threshold: 1024, level: 1 }), async (req, res) => {
    try {
      const params = args(req);
      const report = await coldWait((reports || reportsFor(db)).get(kind, ...params));
      reportHeaders(res, report, prefix);
      return render(req, res, report.body);
    } catch (error) {
      const waiting = error.code === "REPORT_WARMING";
      if (!waiting) logRouteError(`[/api${path}]`, error);
      res.setHeader("Retry-After", waiting ? "5" : "60");
      res.setHeader("Cache-Control", "no-store");
      sendError(res, 503, warming);
    }
  });
}

module.exports = { registerReport };
