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
  const list = db.prepare(`
    SELECT nickname, best, median, jitter, replies, attempts, updated FROM miami_ping_results
    ORDER BY updated DESC, owner LIMIT 51 OFFSET ?
  `);
  const save = db.prepare(`
    INSERT INTO miami_ping_results(owner,nickname,best,median,jitter,replies,attempts,updated)
    VALUES (@owner,@nickname,@best,@median,@jitter,@replies,@attempts,@updated)
    ON CONFLICT(owner) DO UPDATE SET nickname=excluded.nickname, best=excluded.best,
      median=excluded.median, jitter=excluded.jitter, replies=excluded.replies, attempts=excluded.attempts,
      updated=excluded.updated
    WHERE excluded.updated - miami_ping_results.updated >= 8000
  `);

  router.get("/", (req, res) => {
    const page = Number(req.query.page || 0);
    if (!Number.isSafeInteger(page) || page < 0 || page > 1000000) return res.sendStatus(400);
    const rows = list.all(page * 50);
    res.set("Cache-Control", "no-store").json({ rows: rows.slice(0, 50), more: rows.length > 50 });
  });

  router.post("/", express.json({ limit: "2kb" }), (req, res) => {
    const { key, nickname, samples } = req.body || {};
    if (typeof key !== "string" || !/^[a-f0-9]{64}$/.test(key) ||
        typeof nickname !== "string" || !nickname.trim() || nickname.length > 24 ||
        /[\p{Cc}\p{Cf}]/u.test(nickname) ||
        !Array.isArray(samples) || samples.length !== 10 ||
        !samples.every(v => v === null || (Number.isFinite(v) && v >= 0 && v <= 10000))) {
      return res.sendStatus(400);
    }
    const values = samples.filter(v => v !== null).sort((a,b) => a-b);
    if (!values.length) return res.sendStatus(400);
    let delta = 0, pairs = 0;
    for (let i = 1; i < samples.length; i++) {
      if (samples[i] !== null && samples[i-1] !== null) {
        delta += Math.abs(samples[i] - samples[i-1]);
        pairs++;
      }
    }
    const middle = Math.floor(values.length / 2);
    const result = save.run({
      owner: createHash("sha256").update(key).digest("hex"),
      nickname: nickname.trim(), best: values[0], replies: values.length, attempts: samples.length,
      median: (values[middle] + values[Math.floor((values.length-1)/2)]) / 2,
      jitter: pairs ? delta / pairs : null, updated: Date.now()
    });
    res.sendStatus(result.changes ? 204 : 429);
  });
  return router;
}

module.exports = { createMiamiPingRouter };
