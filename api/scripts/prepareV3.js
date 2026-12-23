"use strict";

// Only the selected read-only route handlers below run in this process.
// No network listener, database migrations, ingestion, or production app startup.
const fs = require("node:fs");
const os = require("node:os");
const Database = require("better-sqlite3");
const config = require("../src/config");
const { writer } = require("../src/lib/v3Reads");
const { compare } = require("../src/workers/roundComparison");
const { createGameDetailsReader } = require("../src/pickup/gameDetailsReader");
const { createMatchPlayerLoader } = require("../src/db/matchPlayers");
const enc = encodeURIComponent;

const render = require("../src/lib/renderPublicRead");

async function prepare() {
  os.setPriority(0, os.constants.priority.PRIORITY_LOW);
  const db = new Database(config.ELO_DB, { readonly: true, fileMustExist: true, timeout: 1000 });
  const options = {
    db, ...require("../src/helpers/values"), ...require("../src/helpers/http"),
    ...require("../src/helpers/cache"), ...require("../src/serializers/match"),
    loadMatchPlayers: createMatchPlayerLoader(db), dataDir: config.DATA_DIR,
    MAX_PLAYER_MATCH_LIMIT: config.MAX_PLAYER_MATCH_LIMIT, maxMatchLimit: config.MAX_MATCH_LIMIT
  };
  const store = writer(db);
  const active = require("../src/routes/players").createPlayersRouter(options);
  const pairs = require("../src/routes/compare").createCompareRouter({
    ...options, ...require("../src/helpers/urls"),
    ...require("../src/db/statements").createCompareStatements(db, options.matchColumns)
  });
  const maps = require("../src/routes/maps").createMapsRouter(options);
  const matches = require("../src/routes/matches").createMatchesRouter(options);
  const carries = require("../src/routes/pickupFlagCarry").createPickupFlagCarryRouter(options);
  const layers = require("../src/routes/flagDeaths").createFlagDeathRouter(options);
  const limit = Math.min(32, Math.max(1, Number.parseInt(process.env.V3_PREPARE_COUNT, 10) || 6));
  const recent = db.prepare(`SELECT match_id, map_name FROM matches
    WHERE status='completed' AND match_type='pickup' AND player_format='4v4' AND expected_players=8
    ORDER BY created_at DESC, match_id DESC LIMIT ?`).all(limit);
  const popular = db.prepare(`SELECT map_name FROM matches WHERE status='completed' AND match_type='pickup'
    GROUP BY map_name ORDER BY COUNT(*) DESC LIMIT ?`).pluck().all(limit);
  const ids = db.prepare(`SELECT rc.player_id FROM rating_changes rc JOIN ratings rt ON rt.player_id=rc.player_id JOIN matches m USING(match_id)
    WHERE m.status='completed' AND m.match_type='pickup' GROUP BY rc.player_id
    ORDER BY COUNT(DISTINCT rc.match_id) DESC, rc.player_id LIMIT ?`).pluck().all(limit);
  const raw = new Database(config.ELO_DB, { readonly: true, fileMustExist: true });
  const replays = createGameDetailsReader(config.GAME_DETAILS_DB, { disk: true, offline: true });
  const put = async (router, url) => store.save(url, await render(router, url));
  try {
    db.pragma("temp_store = MEMORY");
    db.pragma("cache_size = -32768");
    db.exec(fs.readFileSync(require.resolve("../src/db/weaponTotals.sql"), "utf8"));
    await require("../src/db/eventIndex")(db, db.name, { once: true });
    const defense = require("../src/routes/defenseIq").createDefenseIqRouter(options);
    const iq = await render(defense, "/defense-iq/options");
    store.save("/defense-iq/options", iq);
    for (const match of iq.data.matches.filter(m => m.hasDefenseData).slice(0, limit)) {
      const url = "/defense-iq?match=" + enc(match.id);
      const detail = await render(defense, url);
      store.save(url, detail);
      for (const player of detail.data.players) {
        if (iq.data.players.some(p => p.id === player.id) && iq.data.maps.includes(match.map)) {
          await put(defense, "/defense-iq?player=" + enc(player.id) + "&map=" + enc(match.map));
        }
      }
    }
    // Cap quadratic work even when the site prepares a larger player directory.
    const frequent = ids.slice(0, 8);
    for (const p1 of frequent) {
      for (const p2 of frequent) {
        if (p1 !== p2) await put(pairs, "/compare?p1=" + enc(p1) + "&p2=" + enc(p2));
      }
    }
    const analytics = require("../src/routes/analytics").createAnalyticsRouter(options);
    await put(analytics, "/analytics/rounds");
    for (const id of ids) {
      const base = "/player/" + enc(id);
      const url = base + "/granular?includeSample=1&limit=20";
      const payload = await render(active, url);
      const data = payload.data;
      if (!data.source.granularAvailable) throw new Error("Event tables unavailable");
      store.save(url, payload);
      await put(active, base + "/granular/events?limit=20&offset=0");
      await put(active, base + "/recent?limit=5000");
      await put(active, base + "/recent?limit=15");
      await put(active, base + "/v3");
      await put(active, base + "/permap");
      for (const suffix of ["flag-carry", "flag-carry-matches", "flag-carries"]) {
        await put(carries, base + "/" + suffix);
      }
    }
    for (const name of new Set([...popular, ...recent.map(m => m.map_name)])) {
      if (!/^[a-z0-9_-]{1,64}$/i.test(name)) continue;
      const base = "/map/" + enc(name);
      await put(maps, base + "/matches?limit=5000");
      await put(maps, base + "/players");
      await put(layers, base + "/flag-deaths");
      for (const role of ["offense", "defense"]) {
        const url = base + "/kills?role=" + role;
        const payload = await render(layers, url);
        store.save(url, payload);
        store.save(url + "&format=columns", require("../src/lib/killColumns")(payload));
      }
      if (!raw.prepare("SELECT 1 FROM matches m WHERE m.status='completed' AND m.map_name=? AND EXISTS (SELECT 1 FROM match_player_classes c WHERE c.match_id=m.match_id) LIMIT 1").get(name)) continue;
      const { body, profiles } = compare(raw, name);
      const url = "/analytics/rounds?map=" + enc(name);
      store.save(url, body);
      for (const [id, history] of profiles) store.save(url + "&player=" + enc(id), history);
    }
    for (const { match_id: id } of recent) {
      await put(matches, "/match/" + enc(id) + "/preview");
      for (const round of [1, 2]) {
        const clock = "/match/" + enc(id) + "/round/" + round + "/replay-clock";
        const alignment = await render(matches, clock);
        if (Number.isFinite(alignment.offsetSeconds)) store.save(clock, alignment);
        try { await replays.read(id, round); }
        catch (error) { console.warn("[v3-reads] replay unavailable", error.message); }
      }
    }
    const elo = require("../src/routes/shadowElo").createShadowEloRouter(options);
    await put(elo, "/elo-pool?page=0");
    await put(elo, "/shadow-elo?limit=20");
    store.finish();
  } finally {
    raw.close();
    db.close();
  }
}

prepare().catch(error => { console.error("[v3-reads]", error.message); process.exitCode = 1; });
