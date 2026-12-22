import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Failure } from "./PlayerUI";
import { fmt, label, Totals } from "./ReportUI";
import s from "./analysis.module.css";

const metrics = [
  "kills", "deaths", "kdr", "enemy_damage", "flag_captures", "flag_touches",
  "initial_touches", "flag_time_seconds", "flag_carrier_kills", "sentry_kills",
  "conced_kills", "team_kills", "team_damage", "suicides",
] as const;
type Round = Record<(typeof metrics)[number], number> & {
  id: number;
  name: string;
  match: string;
  round: number;
  date: number;
  rank: number;
  rating: string;
  percentile: number;
};
type Group = { class: string; side: string; rounds: Round[] };

function useRounds<T>(url: string) {
  return useQuery<T[]>({
    queryKey: ["round-comparison", url],
    staleTime: 300000,
    retry: 2,
    retryDelay: 3000,
    queryFn: async ({ signal }) => {
      const response = await fetch(url, { signal, credentials: "omit" });
      if (!response.ok) throw Error("Comparison unavailable");
      const data = await response.json();
      if (!Array.isArray(data)) throw Error("Invalid round report");
      return data;
    },
  });
}

function matchLink(r: Round) {
  return <a href={"match.html?id=" + encodeURIComponent(r.match)}>#{r.match} · R{r.round}</a>;
}

function comparisonKey(r: Round) {
  return [r.match, r.round, r.id].join("/");
}

function Breakdown({ rows, selected }: { rows: Round[]; selected: Round }) {
  const [best, setBest] = useState(false);
  const [choice, choose] = useState("");
  const rival = rows.find(r => comparisonKey(r) === choice)
    ?? rows.find(r => r.id !== selected.id)
    ?? rows.find(r => r !== selected)!;
  const seen = new Set<number>();
  const leaders = [];
  for (const row of rows) {
    if (best && seen.has(row.id)) continue;
    leaders.push(row);
    seen.add(row.id);
    if (leaders.length === 100) break;
  }
  return (
    <>
      <div className={s.focus}>
        <h3>{selected.name} · {matchLink(selected)}</h3>
        <div>{new Date(selected.date * 1000).toLocaleDateString()}</div>
      </div>
      <Totals items={{
        Percentile: fmt(selected.percentile) + "%",
        "NN rating": selected.rating + " / 10",
        "Round rank": "#" + fmt(selected.rank),
        "Qualifying rounds": fmt(rows.length),
      }} />
      <div className={s.grid}>
        <section>
          <h3>Round breakdown</h3>
          <p>Rival · {rival.name} · {matchLink(rival)} · NN {rival.rating}</p>
          <div className={s.scroll}>
            <table>
              <thead><tr><th>Stat</th><th>Selected</th><th>Average</th><th>Rival</th></tr></thead>
              <tbody>
                {metrics.map(key => (
                  <tr key={key}>
                    <td>{key === "flag_time_seconds" ? "Flag time (s)" : label(key)}</td>
                    <td><em>{fmt(selected[key])}</em></td>
                    <td>{fmt(rows.reduce((sum, r) => sum + r[key], 0) / rows.length)}</td>
                    <td>{fmt(rival[key])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section>
          <h3>Top {leaders.length} · Pick a rival</h3>
          <p><label><input type="checkbox" checked={best} onChange={e => setBest(e.target.checked)} />
            {" "}Best round per player · Ranks include all rounds</label></p>
          <div className={s.scroll}>
            <table>
              <thead><tr><th>Rank</th><th>Player</th><th>Match</th><th>NN / 10</th></tr></thead>
              <tbody>
                {leaders.map(r => (
                  <tr key={r.rank} data-active={r === selected}>
                    <td>#{r.rank}</td>
                    <td><button aria-pressed={r === rival} onClick={() => choose(comparisonKey(r))}>
                      {r.name}
                    </button></td>
                    <td>{matchLink(r)}</td><td>{r.rating}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}

function MapRounds({ map }: { map: string }) {
  const query = useRounds<Group>("/api/analytics/rounds?map=" + encodeURIComponent(map));
  const [group, setGroup] = useState("");
  const [term, search] = useState("");
  const [selection, select] = useState("");
  if (!query.data) return query.isError
    ? <Failure what="round comparisons" retry={query.refetch} />
    : <p role="status">Scoring historical rounds…</p>;
  if (!query.data.length) return <p>No class and side have four qualifying rounds here.</p>;
  const groups = [...query.data].sort((a, b) => b.rounds.length - a.rounds.length);
  const title = (g: Group) => label(g.class) + " · " + g.side;
  const current = groups.find(g => title(g) === group) ?? groups[0];
  const description = (r: Round) => r.name + " · #" + r.match + " R" + r.round;
  const filtered = current.rounds
    .filter(r => description(r).toLowerCase().includes(term.trim().toLowerCase()))
    .sort((a, b) => b.date - a.date);
  const selected = filtered.find(r => comparisonKey(r) === selection) ?? filtered[0];
  return (
    <>
      <div className={s.controls}>
        <label>Class and side
          <select value={title(current)} onChange={e => setGroup(e.target.value)}>
            {groups.map(g => <option key={title(g)} value={title(g)}>{title(g)} ({fmt(g.rounds.length)})</option>)}
          </select>
        </label>
        <label>Player or match ID
          <input type="search" placeholder="Name or match ID" value={term} onChange={e => search(e.target.value)} />
        </label>
        <label>Player and round
          <select value={selected ? comparisonKey(selected) : ""} onChange={e => select(e.target.value)}>
            {filtered.map(r => (
              <option key={r.rank} value={comparisonKey(r)}>
                {description(r)} · {new Date(r.date * 1000).toLocaleDateString()}
              </option>
            ))}
          </select>
        </label>
      </div>
      {selected
        ? <Breakdown key={title(current) + comparisonKey(selected)} rows={current.rounds} selected={selected} />
        : <p role="status">No matching rounds. Try another player or match ID.</p>}
    </>
  );
}

export default function RoundComparison() {
  const query = useRounds<string>("/api/analytics/rounds");
  const [choice, setMap] = useState("");
  if (!query.data) return query.isError
    ? <Failure what="maps" retry={query.refetch} />
    : <p role="status">Loading maps…</p>;
  const maps = query.data;
  const map = maps.includes(choice) ? choice : maps.find(m => m.toLowerCase() === "phantom") ?? maps[0];
  if (!map) return <p>No completed maps with class history yet.</p>;
  return (
    <>
      <div className={s.row}>
        <h2>Round comparison</h2>
        <select aria-label="Map" value={map} onChange={e => setMap(e.target.value)}>
          {maps.map(m => <option key={m}>{m}</option>)}
        </select>
      </div>
      <p>Compare one round with all qualifying performances on the same map, class and side.</p>
      <MapRounds key={map} map={map} />
      <details>
        <summary>How rankings work</summary>
        <p>NN v2 scores every appearance against the group. The percentile measures the share of other rounds beaten, with half credit for tied scores. Divide by ten for the NN rating. Rank uses the NN tiebreakers.</p>
        <p>At least four active rounds are required. Recorded class time must cover 70% of the round and the main class must account for 70% of recorded time. Stats include class switches. Team assignments determine offense and defense.</p>
      </details>
    </>
  );
}
