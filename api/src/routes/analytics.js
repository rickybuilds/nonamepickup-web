"use strict";
const express = require("express");
const { registerReport } = require("../helpers/reportRoute");

function createAnalyticsRouter({ db, positiveInt, sendError, logRouteError, reports }) {
  const router = express.Router();
  registerReport(router, "/analytics", { db, reports, sendError, logRouteError }, {
    kind: "analytics", prefix: "Analytics", warming: "analytics_warming",
    args: req => [positiveInt(req.query.limit, 5, 1, 10)]
  });
  return router;
}
module.exports = { createAnalyticsRouter };
