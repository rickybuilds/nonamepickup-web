"use strict";

const { gzip } = require("node:zlib");

// One immutable projection for the current full response. Compare the body
// itself because a restored report may not have a revision until refreshed.
let latest;
function prepareDefense(body, parsed) {
  if (latest?.body === body) return latest;
  const payload = parsed || JSON.parse(body);
  const maps = payload.data.maps.map(map => ({
    ...map,
    classes: map.classes && Object.fromEntries(Object.entries(map.classes)
      .map(([id, bucket]) => [id, { ...bucket, observations: [] }]))
  }));
  const summary = JSON.stringify({ ...payload, data: { ...payload.data, maps } });
  const view = { body, payload, summary };
  latest = view;
  gzip(body, { level: 1 }, (error, bytes) => {
    if (!error) view.fullGzip = bytes;
  });
  gzip(summary, { level: 1 }, (error, bytes) => {
    if (!error) view.gzip = bytes;
  });
  return view;
}

function sendDefense(req, res, body, sendError) {
  const { detail, map, class: classId } = req.query;
  if (detail !== "summary" && detail !== "selected") {
    res.vary("Accept-Encoding");
    if (latest?.body === body && latest.fullGzip && req.acceptsEncodings("gzip", "identity") === "gzip") {
      return res.set("Content-Encoding", "gzip").send(latest.fullGzip);
    }
    return res.send(body);
  }
  const view = prepareDefense(body);
  if (detail === "summary") {
    res.vary("Accept-Encoding");
    if (view.gzip && req.acceptsEncodings("gzip", "identity") === "gzip") {
      res.set("Content-Encoding", "gzip");
      return res.send(view.gzip);
    }
    return res.send(view.summary);
  }

  const { payload } = view;
  const maps = payload.data.maps.filter(item => item.map === map);
  if (!maps.length || !payload.data.classes.some(item => item.id === classId)) {
    return sendError(res, 400, "invalid_defense_selection");
  }
  // Never mutate the shared full report when serving one map and class.
  return res.json({ ...payload, data: { ...payload.data, maps: maps.map(item => ({
    ...item, classes: item.classes && Object.fromEntries(Object.entries(item.classes)
      .filter(([id]) => id === classId))
  })) } });
}

module.exports = { prepareDefense, sendDefense };
