// Generate a portable report from the private cache. Only display names and match IDs leave the cache.
import fs from "node:fs";
const [source, destination] = process.argv.slice(2);
const report = JSON.parse(fs.readFileSync(source, "utf8"));
const reasons = {
  noNN: "No NN score",
  duplicate: "Duplicate candidates",
  coverage: "Incomplete rounds",
  warmup: "No prior baseline",
  mismatch: "Score mismatch",
};
const data = report
  .map((m) => ({
    id: m.id,
    date: new Date(m.created_at * 1000).toISOString().slice(0, 10),
    map: m.map,
    official: m.official,
    reason: reasons[m.reason],
    strict: m.rows?.every((p) =>
      p.details.every((d) => d.peers.every((t) => t.key.includes("/"))),
    ),
    players: m.rows?.map((p) => [
      p.name,
      p.defense,
      p.rank,
      p.before,
      +p.after.toFixed(2),
      p.oldCombat,
      +p.combat.toFixed(2),
      p.fullRank,
      +p.fullScore.toFixed(2),
      +(p.fullScore - p.before + p.oldCombat).toFixed(2),
      p.priorRank,
      +p.priorScore.toFixed(2),
      +(p.priorScore - p.before + p.oldCombat).toFixed(2),
    ]),
  }))
  .reverse();
const html = fs.readFileSync(
  new URL("./class-mvp-report.html", import.meta.url),
  "utf8",
);
fs.writeFileSync(
  destination,
  html.replace("MVP_ARCHIVE_DATA", () =>
    JSON.stringify(data).replaceAll("<", "\\u003c"),
  ),
);
