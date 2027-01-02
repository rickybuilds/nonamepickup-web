// Node 24: node scripts/class-mvp.mjs <private-cache-directory> [--offline]
// Only the aggregate benchmark file belongs in the web build.
import fs from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import {
  appearances,
  monthOf,
  previewScores,
} from "../apps/web/src/classMvp.ts";
import official from "../api/src/lib/nnMvp.js";

const directory = process.argv[2];
if (!directory)
  throw Error("Specify a private cache directory outside the website.");
fs.mkdirSync(directory, { recursive: true });
const file = (name) => path.join(directory, name);
const read = (name) => JSON.parse(fs.readFileSync(file(name), "utf8"));
const save = (name, data) => fs.writeFileSync(file(name), JSON.stringify(data));
async function request(endpoint) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const response = await fetch(
      "https://nonamepickup.servehalflife.com/api/" + endpoint,
      { signal: AbortSignal.timeout(30000) },
    );
    if (
      response.status === 429 ||
      response.status === 503 ||
      response.status === 502
    ) {
      await sleep(
        1000 *
          Math.max(
            5,
            Number(response.headers.get("Retry-After")) ||
              (response.status === 502 ? 5 : 60),
          ),
      );
      continue;
    }
    if (!response.ok) throw Error(endpoint + " " + response.status);
    return response.json();
  }
  throw Error("Could not read " + endpoint);
}
if (!process.argv.includes("--offline")) {
  const ids = [];
  do {
    const page = await request(
      "matches?archive=1&limit=500&offset=" + ids.length,
    );
    ids.push(...page.data.map((m) => m.id));
    if (ids.length >= page.total) break;
    if (!page.data.length) throw Error("Incomplete archive");
  } while (true);
  save("index.json", [...new Set(ids)]);
  for (const id of new Set(ids)) {
    if (!/^[a-z0-9_-]+$/i.test(id)) throw Error("Unexpected match ID");
    if (fs.existsSync(file(id + ".json"))) continue;
    await sleep(350);
    const { match } = await request("match/" + id + "/preview");
    if (match.id !== id) throw Error("Unexpected match");
    const { created_at, map_name, rounds, round_player_stats, mvp_source } =
      match;
    const players = (match.nn_mvp?.players ?? []).map(
      ({ player_key, display_name, rank, components, final_score, raw }) => ({
        player_key,
        display_name,
        rank,
        components,
        final_score,
        raw,
      }),
    );
    save(id + ".json", {
      id,
      created_at,
      map_name,
      rounds,
      round_player_stats,
      mvp_source,
      players,
    });
  }
}

const games = read("index.json")
  .map((id) => read(id + ".json"))
  .sort((a, b) => a.created_at - b.created_at);
const groups = new Map();
function learn(game) {
  for (const row of appearances(game)) {
    if (row.times.length !== 1 || row.times[0].class_name === "unknown")
      continue;
    const key = row.side + "/" + row.times[0].class_name;
    for (const bucket of [game.map_name + "/" + key, key, row.side]) {
      if (!groups.has(bucket)) groups.set(bucket, [0, 0, 0, 0, 0, 0, 0]);
      const moments = groups.get(bucket);
      moments[0]++;
      row.values.forEach((v, i) => {
        moments[1 + 2 * i] += v;
        moments[2 + 2 * i] += v * v;
      });
    }
  }
}
function snapshot() {
  const result = {};
  for (const [key, [n, ...sums]] of groups) {
    if (n < 30) continue;
    result[key] = [
      n,
      ...sums.map((sum, i) =>
        Number(
          (i % 2 === 0
            ? sum / n
            : Math.sqrt(Math.max(0, sum / n - (sums[i - 1] / n) ** 2))
          ).toFixed(5),
        ),
      ),
    ];
  }
  return result;
}

// Reconstruct the public NN ranking from the published candidate inputs.
function reproduce(game) {
  const rows = game.players.map((p) => ({
    ...p.raw,
    player_key: p.player_key,
    // Already qualified candidates can include a damage-taken-only player.
    damage_taken: 1,
  }));
  const result = official.buildNnMvp({
    playerStats: rows,
    roundPlayerStats: rows,
    flagCarrierKills: rows,
    formulaVersion: official.formulaVersionForMatch(game.created_at),
  });
  return game.players.every(
    (p, i) =>
      result.players[i]?.player_key === p.player_key &&
      result.players[i].final_score === p.final_score,
  );
}
const months = {},
  report = [],
  counts = {};
let verified = 0;
for (const game of games) {
  const month = monthOf(game.created_at);
  const benchmarks = (months[month] ??= snapshot());
  const { id, players, map_name, created_at, mvp_source } = game;
  const item = { id, map: map_name, created_at, official: mvp_source === "nn" };
  if (!players.length) item.reason = "noNN";
  else if (new Set(players.map((p) => p.player_key)).size !== players.length)
    item.reason = "duplicate";
  else if (!reproduce(game)) item.reason = "mismatch";
  else {
    verified++;
    const scored = previewScores(game, players, benchmarks);
    if (!scored)
      item.reason = !benchmarks.D || !benchmarks.O ? "warmup" : "coverage";
    else {
      item.reason = "compared";
      item.changed = scored[0].p.rank !== 1;
      const full = previewScores(game, players, benchmarks, true);
      const prior = previewScores(game, players, benchmarks, true, false);
      item.revisedWinner = prior[0].p !== full[0].p;
      item.fullChanged = full[0].p.rank !== 1;
      item.rows = scored.map(({ p, combat, score, details }, i) => ({
        key: p.player_key,
        name: p.display_name,
        rank: p.rank,
        previewRank: i + 1,
        fullRank: full.findIndex((r) => r.p === p) + 1,
        fullScore: full.find((r) => r.p === p).score,
        priorRank: prior.findIndex((r) => r.p === p) + 1,
        priorScore: prior.find((r) => r.p === p).score,
        before: p.final_score,
        after: score,
        oldCombat: p.components.combat,
        combat,
        defense: details.find((d) => d.side === "D")?.primary ?? "none",
        details,
      }));
    }
    learn(game);
  }
  counts[item.reason] = (counts[item.reason] || 0) + 1;
  report.push(item);
}
const compared = report.filter((m) => m.rows);
const strict = compared.filter((m) =>
  m.rows.every((p) =>
    p.details.every((r) => r.peers.every((t) => t.key.includes("/"))),
  ),
);
const summary = {
  matches: games.length,
  verified,
  counts,
  changed: compared.filter((m) => m.changed).length,
  fullChanged: compared.filter((m) => m.fullChanged).length,
  revisedWinners: compared.filter((m) => m.revisedWinner).length,
  fullOfficialChanged: compared.filter((m) => m.official && m.fullChanged)
    .length,
  fullStrictChanged: strict.filter((m) => m.fullChanged).length,
  strict: strict.length,
  strictChanged: strict.filter((m) => m.changed).length,
  official: compared.filter((m) => m.official).length,
  officialChanged: compared.filter((m) => m.official && m.changed).length,
};
save("results.json", report);
console.log(summary);
const through = games.at(-1).created_at;
fs.writeFileSync(
  new URL("../apps/web/src/mvpBenchmarks.json", import.meta.url),
  JSON.stringify({ through, months, latest: snapshot(), summary }) + "\n",
);
