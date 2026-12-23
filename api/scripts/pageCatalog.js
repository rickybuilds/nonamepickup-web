"use strict";

// Discovery uses the same timed reads as the UI. No extra warmup requests.
const core = [
  "home", "queue", "matches?limit=20", "matches?limit=50&includePending=1",
  "player-identities", "leaderboard?limit=2000&days=0", "analytics?limit=5",
  "mapaverages", "topplayers?days=30", "stats/summary", "stats/players",
  "stats/mostGamesAndTies", "stats/streaks", "stats/mvps?limit=5",
  "stats/matchOutcomes", "stats/capture-ratings", "stats/defense-ratings?detail=summary"
];

const classic = ("index leaderboard player compare matches match map analytics mvp-breakdown live " +
  "round-playback speedruns speedrun-map speedrun-maps speedrun-player speedrun-replay defense-iq " +
  "tracker kicked coolest-dude map-vision-compare mvp-comparison pickup-live pickup-replay replay-v2 " +
  "prediction-rules predictions vegasodds ping admin-elo muted").split(" ");
const preview = [...classic.filter(page => page !== "muted"), "wrapped"];
const list = x => Array.isArray(x) ? x : [];
const valid = x => x != null && !["", ".", "..", "(unknown)"].includes(String(x).trim());
const enc = encodeURIComponent;
const unique = values => [...new Set(values.filter(valid).map(String))];

async function pages({ get, skip, count, all, v3 }) {
  // Capture the actual first visit to each of the original 17 feeds.
  const feeds = {};
  for (const path of core) {
    const body = await get(path, path);
    if (["queue", "matches", "leaderboard", "mapaverages", "player-identities", "stats/defense-ratings"]
      .includes(path.split("?")[0])) feeds[path.split("?")[0]] ??= body;
  }
  const sample = values => all ? values : values.slice(0, count);
  function select(label, values) {
    const ids = unique(values);
    if (!ids.length) skip(label, "No eligible IDs returned");
    return sample(ids);
  }
  const matches = list(feeds.matches?.data);
  const ratings = list(feeds.leaderboard?.data);
  const players = select("player profiles", [...ratings].sort((a,b) =>
    Number(b.games) - Number(a.games)).map(p => p.id));
  const maps = select("pickup maps", list(feeds.mapaverages?.data).map(row => row.map));
  const matchIds = unique(matches.map(m => m.id));
  const linked = ratings.find(p => valid(p.id) && p.steam_id);

  for (const path of ["matches?archive=1&limit=20&offset=0", "matches?limit=5",
    "leaderboard?limit=2000&days=7", "stats/mvps?limit=10", "stats/defense-ratings",
    "matches?limit=5000&offset=0&includePending=1", "supporters", "coolest-dude/tags",
    "kicked", "muted", "miami-ping", "predictions/config", "predictions/standings",
    "elo-pool?page=0", "shadow-elo?limit=20", "spelling/active", "status", "health"]) {
    if (v3 && ["matches?limit=5000&offset=0&includePending=1", "muted", "leaderboard?limit=2000&days=7", "stats/mvps?limit=10", "spelling/active"].includes(path)) continue;
    await get(path, path);
  }
  if (v3) {
    await get("V3 archive", "matches?includePending=1&limit=20&offset=0");
    await get("V3 recordings", "matches?limit=4&offset=0");
  }
  if (players.length) {
    await get("player search", "players/search?limit=8&q=" + enc(players[0]));
    await get("directory search", "players/search?directory=1&limit=13&q=" + enc(players[0]));
  }
  if (players.length > 1) await get("player comparison", "compare?p1=" + enc(players[0]) + "&p2=" + enc(players[1]) + (v3 ? "&offset=0" : ""));
  else skip("player comparison", "Two players required");
  if (linked) await get("Steam profile", "steam/profile/" + enc(linked.id));
  else skip("Steam profile", "No linked Steam account");

  const live = list(feeds.queue?.liveMatches).find(m => valid(m.serverKey) && valid(m.match_id) && [1,2].includes(Number(m.round)));
  if (live) {
    const path = "pickup-live/viewer/" + enc(live.serverKey) + "/" + enc(live.match_id) + "/" + Number(live.round);
    if (await get("live metadata", path)) await get("live snapshot", path + "/snapshot");
  } else skip("live metadata and snapshot", "No active round");

  const options = (await get("defense options", "defense-iq/options"))?.data;
  const iq = list(options?.matches).find(m => m.hasDefenseData) || options?.matches?.[0];
  if (valid(iq?.id)) {
    const result = await get("defense match", "defense-iq?match=" + enc(iq.id));
    const player = result?.data?.players?.[0]?.id;
    if (valid(player) && valid(iq.map)) await get("defense player", "defense-iq?player=" + enc(player) + "&map=" + enc(iq.map));
    else skip("defense player", "No player and map pair");
  } else skip("defense match and player", "No defense options");
  const defense = feeds["stats/defense-ratings"]?.data;
  const map = list(defense?.maps).find(m => valid(m.map) && m.classes);
  const role = list(defense?.classes).find(c => map?.classes[c.id]?.games) || defense?.classes?.[0];
  if (map && valid(role?.id)) await get("defense selection", "stats/defense-ratings?detail=selected&map=" + enc(map.map) + "&class=" + enc(role.id));
  else skip("defense selection", "No defense map and class");

  const rounds = list(await get("round catalog", "analytics/rounds"));
  const roundMaps = select("round comparisons", [...matches.map(m => m.map_name).filter(name => rounds.includes(name)), ...rounds]);
  for (const name of roundMaps) {
    const path = "analytics/rounds?map=" + enc(name);
    const group = await get("round comparison", path);
    const game = matches.find(m => m.map_name === name);
    const id = game?.blueTeam?.[0]?.id ?? players[0];
    if (group && valid(id)) await get("round history", path + "&player=" + enc(id));
  }

  for (const id of players) {
    const path = "player/" + enc(id) + "/";
    for (const suffix of ["v3", "recent?limit=15", "recent?limit=300", "recent?limit=5000",
      "permap", "granular?includeSample=1&limit=20", "granular/events?limit=20&offset=0",
      "flag-carry", "flag-carry-matches", "flag-carries"]) {
      if (v3 && suffix === "recent?limit=300") continue;
      await get("player " + suffix, path + suffix);
    }
    await get("Vegas odds", "vegasodds/" + enc(id));
  }

  for (const name of maps) {
    const base = "map/" + enc(name) + "/";
    for (const suffix of ["players", "matches", "matches?limit=5000", "flag-deaths", "kills?role=offense", "kills?role=defense"]) {
      if (v3 && suffix === "matches") continue;
      await get("map " + suffix, base + suffix + (v3 && suffix.startsWith("kills?") ? "&format=columns" : ""));
    }
  }

  const tracker = list(feeds["player-identities"]?.data).map(p => p.steam_id);
  if (all) {
    const total = Number(feeds["player-identities"]?.pagination?.total || 0);
    for (let page = 2; page <= Math.ceil(total / 10); page++) {
      const body = await get("tracker listing", "player-identities?page=" + page);
      if (!body?.data?.length) break;
      tracker.push(...body.data.map(p => p.steam_id));
    }
  }
  for (const id of select("tracker details", tracker)) await get("tracker detail", "player-identities/" + enc(id));

  if (all) {
    const total = Number(feeds.matches?.total);
    let offset = matches.length;
    while (offset && offset < total) {
      const page = await get("match listing", "matches?limit=100&offset=" + offset);
      const rows = list(page?.data);
      if (!rows.length) { skip("match listing", "Incomplete pagination"); break; }
      matchIds.push(...rows.map(m => m.id));
      offset += rows.length;
    }
  }
  let playable = 0;
  for (const id of select("match detail", matchIds)) {
    // The Classic GET may persist an MVP. Only the preview is read-only.
    await get("match and MVP preview", "match/" + enc(id) + "/preview");
    for (const round of [1, 2]) {
      const path = "pickup-replays/viewer/" + enc(id) + "/" + round;
      const available = await get("replay availability", path + "/availability");
      if (!available?.available) continue;
      playable++;
      await get("round playback", path + "/tactical");
      await get("replay clock", "match/" + enc(id) + "/round/" + round + "/replay-clock");
      if (!v3 && playable === 1) await get("legacy replay metadata", path, [410]);
    }
  }
  if (!playable) skip("round playback", "No replay available for these matches");

  await speedruns({ get, select, skip, all });
  const years = await get("Wrapped years", "wrapped/years.json", [401,403,404]);
  const year = list(years?.years).find(y => /^\d{4}$/.test(y));
  if (year) {
    await get("Wrapped community", "wrapped/" + year + "/community.json");
    const id = players[0];
    if (id) {
      const personal = await get("Wrapped player years", "wrapped/years.json?id=" + enc(id));
      const own = list(personal?.years).find(y => /^\d{4}$/.test(y));
      if (own) await get("Wrapped player", "wrapped/" + own + "/" + enc(id) + ".json");
      else skip("Wrapped player", "No public season for sampled player");
    }
  } else skip("Wrapped stories", "No published season on this API");
}

async function speedruns({ get, select, skip, all }) {
  const summary = await get("speedrun home", "speedruns/summary");
  const cards = await get("speedrun maps", "speedruns/maps?limit=10&sort=name&with_records=1&paginated=1");
  const records = list(await get("speedrun records", "speedruns/records?limit=100"));
  const runners = list(await get("speedrun runners", "speedruns/players?limit=50"));
  const maps = [...list(summary?.recentRuns).map(r => r.map), ...records.map(r => r.map), ...list(cards?.items).map(c => c.map)];
  const ids = [...runners.map(r => r.discordId), ...list(summary?.topRunners).map(r => r.discordId)];
  const runs = list(summary?.recentRuns).filter(r => r.hasReplay).map(r => r.runId);
  for (const path of ["server-maps", "recent", "comparisons/summary", "comparisons/leaderboard?limit=500&offset=0",
    "comparisons/external-only", "comparisons/missing-internal", "health"]) await get("speedruns/" + path, "speedruns/" + path);
  if (all) {
    for (let offset = 0; offset <= 100000; offset += 200) {
      const page = await get("speedrun map listing", "speedruns/maps?paginated=1&limit=200&offset=" + offset);
      maps.push(...list(page?.items).map(c => c.map));
      if (!page?.pagination?.hasNext || !page.items?.length) break;
    }
    for (let offset = 50; runners.length === 50 && offset <= 100000; offset += 200) {
      const page = list(await get("speedrun runner listing", "speedruns/players?limit=200&offset=" + offset));
      ids.push(...page.map(r => r.discordId));
      if (page.length < 200) break;
    }
  }
  for (const id of select("runner profiles", ids)) {
    await get("runner profile", "speedruns/players/" + enc(id));
    await get("runner comparisons", "speedruns/comparisons/players/" + enc(id), [404]);
  }
  let replayCount = 0, compared = 0;
  for (const name of select("speedrun map detail", maps)) {
    const base = "speedruns/maps/" + enc(name);
    const detail = await get("speedrun map", base);
    await get("speedrun progression", base + "/progression");
    const compare = "speedruns/comparisons/maps/" + enc(name);
    const result = await get("speedrun map comparison", compare, [404]);
    const record = list(detail?.leaderboard).find(r => r.hasReplay && valid(r.steamId) && valid(r.classId));
    const classId = result?.comparisons?.[0]?.classId ?? result?.comparisons?.[0]?.class_id ?? record?.classId;
    if (valid(classId)) compared++;
    if (record) replayCount++;
    if (valid(classId)) await get("speedrun class comparison", compare + "/classes/" + enc(classId), [404]);
    if (record) await get("speedrun record replay", "speedruns/replay/" + enc(name) + "/" + enc(record.classId) + "/" + enc(record.steamId));
    const available = [...list(detail?.recentRuns), ...list(detail?.worldRecordProgression)];
    runs.push(...available.filter(r => r.hasReplay).map(r => r.runId));
  }
  if (!replayCount) skip("speedrun record replay", "No eligible record on sampled maps");
  if (!compared) skip("speedrun class comparison", "No class with comparison data");
  for (const id of select("speedrun run replay", runs)) await get("speedrun run replay", "speedruns/replay/run/" + enc(id));
}

module.exports = { core, classic, preview, pages };
