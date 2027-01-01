"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");

// Mounted at /api/wrapped. Preview is only wired by the loopback dev server.
function wrapped({ db, directory, jailFile, preview = false }) {
  return async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Robots-Tag", "noindex");
    const unavailable = () => {
      res.statusCode = 404;
      res.end();
    };
    const json = (value) => {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(value));
    };
    if (
      !directory ||
      req.method !== "GET" ||
      (!preview && process.env.WRAPPED_RELEASE !== "approved")
    )
      return unavailable();
    try {
      const current = Number(
        new Intl.DateTimeFormat("en-US", {
          year: "numeric",
          timeZone: "America/New_York",
        }).format(new Date()),
      );
      const manifest = JSON.parse(
        await fs.readFile(path.join(directory, "years.json"), "utf8"),
      );
      const complete = preview
        ? []
        : JSON.parse(
            await fs.readFile(path.join(directory, "complete.json"), "utf8"),
          );
      const years = manifest
        .filter(
          (y) =>
            typeof y === "string" &&
            /^\d{4}$/.test(y) &&
            +y >= 2026 &&
            (preview ||
              (+y < current &&
                Array.isArray(complete) &&
                complete.includes(y))),
        )
        .sort()
        .reverse();
      const url = new URL(req.url, "http://localhost");
      if (url.pathname === "/years.json") {
        const id = url.searchParams.get("id") || "community";
        if (!/^(community|\d{1,20})$/.test(id)) return unavailable();
        const available = [];
        for (const year of years) {
          try {
            await fs.access(path.join(directory, year, id + ".json"));
            await fs.access(path.join(directory, year, id + ".png"));
            available.push(year);
          } catch {
            /* A player can miss a season. */
          }
        }
        return json({ ok: true, years: available, preview });
      }
      const match = /^\/(\d{4})\/(community|\d{1,20})\.(json|png)$/.exec(
        url.pathname,
      );
      if (!match || !years.includes(match[1])) return unavailable();
      const [, year, id, type] = match;
      const file = path.join(directory, year, id + "." + type);
      if (type === "png") {
        const image = await fs.readFile(file);
        res.setHeader("Content-Type", "image/png");
        return res.end(image);
      }
      const data = JSON.parse(await fs.readFile(file, "utf8"));
      if (year === "2026" && jailFile) {
        // Only return the requested total. Never send audit records to the browser.
        try {
          const seconds = JSON.parse(await fs.readFile(jailFile, "utf8"))[id];
          if (Number.isSafeInteger(seconds) && seconds > 0) data.stats.jailSeconds = seconds;
        } catch (error) {
          if (error.code !== "ENOENT") console.warn("[wrapped] Jail totals unavailable", error.code || error.name);
        }
      }
      // Side games and their coverage metadata never enter the public payload.
      data.extras = {};
      delete data.casino;
      delete data.backed;
      for (const k of [
        "predictions",
        "correct",
        "blackjack hands",
        "craps bets",
        "duels",
      ])
        delete data.period.first[k];
      // Preferences can change after the archive was built. Fail closed on DB errors.
      if (
        id !== "community" &&
        db.prepare("SELECT hide_elo FROM user_prefs WHERE player_id=?").get(id)
          ?.hide_elo
      ) {
        data.elo = [];
        delete data.peakElo;
        data.monthlyElo = {};
        delete data.social.mapselo;
        delete data.social.withTeamelo;
        delete data.records.gain;
        delete data.records.drop;
        delete data.records.upset;
      }
      return json({ ok: true, data });
    } catch {
      return unavailable();
    }
  };
}
module.exports = { wrapped };
