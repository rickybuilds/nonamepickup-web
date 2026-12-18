"use strict";

const express = require("express");
const { createHash } = require("node:crypto");

function createMiamiPingRouter(db) {
  const router = express.Router();
  db.exec(`
    CREATE TABLE IF NOT EXISTS miami_ping_results (
      owner TEXT PRIMARY KEY, nickname TEXT NOT NULL, best REAL NOT NULL,
      median REAL NOT NULL, jitter REAL, replies INTEGER NOT NULL, updated INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS miami_ping_recent ON miami_ping_results(updated DESC);
  `);
  // Existing rows were all collected in batches of 30.
  if (!db.prepare("PRAGMA table_info(miami_ping_results)").all().some(col => col.name === "attempts")) {
    db.exec("ALTER TABLE miami_ping_results ADD COLUMN attempts INTEGER NOT NULL DEFAULT 30");
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS vultr_ping_results (
      owner TEXT PRIMARY KEY, nickname TEXT NOT NULL, regions TEXT NOT NULL, updated INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS vultr_ping_recent ON vultr_ping_results(updated DESC);
    INSERT OR IGNORE INTO vultr_ping_results(owner,nickname,regions,updated)
      SELECT owner,nickname,json_object('mia',json_object(
        'best',best,'median',median,'jitter',jitter,'replies',replies,'attempts',attempts
      )),updated FROM miami_ping_results;
  `);
  const list = db.prepare(`
    SELECT nickname, regions, updated FROM vultr_ping_results
    ORDER BY updated DESC, owner LIMIT 51 OFFSET ?
  `);
  const save = db.prepare(`
    INSERT INTO vultr_ping_results(owner,nickname,regions,updated)
    VALUES (@owner,@nickname,@regions,@updated)
    ON CONFLICT(owner) DO UPDATE SET nickname=excluded.nickname,
      regions=excluded.regions, updated=excluded.updated
    WHERE excluded.updated - vultr_ping_results.updated >= 8000
  `);

  function summarize(samples) {
    const values = samples.filter(v => v !== null).sort((a,b) => a-b);
    if (!values.length) return { best: null, median: null, jitter: null, replies: 0, attempts: samples.length };
    let delta = 0, pairs = 0;
    for (let i = 1; i < samples.length; i++) {
      if (samples[i] !== null && samples[i-1] !== null) {
        delta += Math.abs(samples[i] - samples[i-1]);
        pairs++;
      }
    }
    const middle = Math.floor(values.length / 2);
    return {
      best: values[0], replies: values.length, attempts: samples.length,
      median: (values[middle] + values[Math.floor((values.length-1)/2)]) / 2,
      jitter: pairs ? delta / pairs : null
    };
  }

  router.get("/", (req, res) => {
    const page = Number(req.query.page || 0);
    if (!Number.isSafeInteger(page) || page < 0 || page > 1000000) return res.sendStatus(400);
    const rows = list.all(page * 50);
    res.set("Cache-Control", "no-store").json({ rows: rows.slice(0, 50).map(row => ({ ...row, regions: JSON.parse(row.regions) })), more: rows.length > 50 });
  });

  router.post("/", express.json({ limit: "2kb" }), (req, res) => {
    const { key, nickname, samples } = req.body || {};
    const cities = ["mia", "mex", "sao", "scl"];
    if (typeof key !== "string" || !/^[a-f0-9]{64}$/.test(key) ||
        typeof nickname !== "string" || !nickname.trim() || nickname.length > 24 ||
        /[\p{Cc}\p{Cf}]/u.test(nickname) ||
        !cities.every(city => Array.isArray(samples?.[city]) && samples[city].length === 10 &&
          samples[city].every(v => v === null || (Number.isFinite(v) && v >= 0 && v <= 10000)))) {
      return res.sendStatus(400);
    }
    const regions = Object.fromEntries(cities.map(city => [city, summarize(samples[city])]));
    if (!cities.some(city => regions[city].replies)) return res.sendStatus(400);
    const result = save.run({
      owner: createHash("sha256").update(key).digest("hex"),
      nickname: nickname.trim(), regions: JSON.stringify(regions), updated: Date.now()
    });
    res.sendStatus(result.changes ? 204 : 429);
  });
  return router;
}

module.exports = { createMiamiPingRouter };
