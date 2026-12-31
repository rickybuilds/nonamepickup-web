import { useState } from "react";
import { classSplit, metrics, useRounds, roundKey, type Round, type Group } from "./roundRatings";
import { useResults, type Match } from "./feeds";
import { Failure, Gem } from "./PlayerUI";
import { fmt, label, Totals } from "./ReportUI";
import s from "./analysis.module.css";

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
        <div>
          <h3>{selected.name}{selected.supporter && <Gem />} · {matchLink(selected)}</h3>
          {selected.classTimes && <small>{classSplit(selected)}</small>}
        </div>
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
          <p>Rival · {rival.name}{rival.supporter && <Gem />} · {matchLink(rival)} · NN {rival.rating}</p>
          <div className={s.scroll}>
            <table className={s.statTable}>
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
            <table className={s.rivalTable}>
              <thead><tr><th>Rank</th><th>Player</th><th>Match</th><th>NN / 10</th></tr></thead>
              <tbody>
                {leaders.map(r => (
                  <tr key={r.rank} data-active={r === selected}>
                    <td>#{r.rank}</td>
                    <td><button aria-pressed={r === rival} onClick={() => choose(comparisonKey(r))}>
                      {r.name}{r.supporter && <Gem />}
                    </button><small className={s.mobileMatch}>{matchLink(r)}</small></td>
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

function MapRounds({ map, match, target }: { map: string; match: string; target?: string }) {
  const query = useRounds<Group>("/api/analytics/rounds?map=" + encodeURIComponent(map));
  const [group, setGroup] = useState("");
  const [term, search] = useState("");
  const [selection, select] = useState<string | null>(null);
  const [limit, expand] = useState(12);
  if (!query.data) return query.isError
    ? <Failure what="round comparisons" retry={query.refetch} />
    : <p role="status">Scoring historical rounds…</p>;
  if (!query.data.length) return <p>No class and side have four qualifying rounds here. Choose another map.</p>;

  const title = (g: Group) => label(g.class) + " · " + g.side;
  const rounds = query.data.flatMap(g => g.rounds.map(r => ({ r, g })))
    .sort((a, b) => b.r.date - a.r.date || a.r.round - b.r.round || a.r.name.localeCompare(b.r.name));
  const latest = match || rounds[0].r.match;
  const needle = term.trim().toLowerCase().replace(/^#/, "");
  const browsing = Boolean(needle || group);
  const results = rounds.filter(({ r, g }) => browsing
    ? (!group || title(g) === group) && (r.name + " " + r.match).toLowerCase().includes(needle)
    : r.match === latest);
  const linked = selection === null && target ? results.filter(({ r }) => roundKey(r) === target) : null;
  const active = linked ? (linked.length === 1 ? linked[0] : undefined)
    : results.find(({ r }) => comparisonKey(r) === selection) ?? results[0];
  function reset() {
    select("");
    expand(12);
  }
  return (
    <>
      <section className={s.roundList} aria-label="Choose a round">
        <div className={s.controls}>
          <label>Find any round on {map}
            <input type="search" placeholder="Player name or match ID" value={term}
              onChange={e => { search(e.target.value); reset(); }} />
          </label>
          <label>Class and side
            <select value={group} onChange={e => { setGroup(e.target.value); reset(); }}>
              <option value="">All classes and sides</option>
              {query.data.map(g => <option key={title(g)} value={title(g)}>{title(g)} ({fmt(g.rounds.length)})</option>)}
            </select>
          </label>
          {browsing && <button onClick={() => { search(""); setGroup(""); reset(); }}>Back to #{latest}</button>}
        </div>
        <h3>{browsing ? fmt(results.length) + " matching rounds" : "Pick a round · #" + latest}</h3>
        {linked && !active && <p role="status">The linked round is unavailable. Choose another round below.</p>}
        {!results.length ? <p role="status">{browsing ? "No matches. Try another name or clear the class filter."
          : "No qualifying rounds for this match yet. Search this map or choose another match."}</p> : (
          <>
            <div className={s.roundPicks}>
              {results.slice(0, browsing ? limit : results.length).map(({ r, g }) => (
                <button key={comparisonKey(r)} aria-pressed={active?.r === r} title={classSplit(r) || undefined}
                  ref={linked && active?.r === r ? node => {
                    if (node) node.parentElement!.scrollTop = node.offsetTop - node.parentElement!.offsetTop;
                  } : undefined}
                  onClick={() => select(comparisonKey(r))}>
                  <b>{r.name}{r.supporter && <Gem />}</b> <em>#{fmt(r.rank)} of {fmt(g.rounds.length)}</em>
                  <small>R{r.round} · {title(g)}</small>
                  {browsing && <small>#{r.match} · {new Date(r.date * 1000).toLocaleDateString()}</small>}
                </button>
              ))}
            </div>
            {browsing && results.length > limit && <button onClick={() => expand(limit + 12)}>Show more rounds</button>}
          </>
        )}
      </section>
      {active && (
        <section className={s.roundDetail} aria-label="Selected round">
          <p role="status"><strong>{active.r.name}{active.r.supporter && <Gem />}</strong> ranked <em>#{fmt(active.r.rank)} of {fmt(active.g.rounds.length)}</em> in {title(active.g)} on {map}.</p>
          <Breakdown key={comparisonKey(active.r)} rows={active.g.rounds} selected={active.r} />
        </section>
      )}
    </>
  );
}

function Picker({ maps, recent }: { maps: string[]; recent: Match[] }) {
  // Keep the user's current comparison stable when the recent results refresh.
  const [pick, setPick] = useState<{ map: string; match: string; target?: string }>(() => {
    const params = new URLSearchParams(location.search);
    const map = params.get("map"), match = params.get("match"), target = params.get("pick");
    if (map && maps.includes(map) && match && target) return { map, match, target };
    return { map: recent[0]?.map_name ?? maps[0], match: recent[0]?.id ?? "" };
  });
  return (
    <>
      <h2>Round comparison</h2>
      <div className={s.roundLayout}>
        <div className={s.controls}>
          <label>Recent matches
            <select value={pick.match} onChange={e => {
              const result = recent.find(m => m.id === e.target.value);
              if (result) setPick({ map: result.map_name, match: result.id });
            }}>
              <option value="" disabled>Choose a recent match</option>
              {pick.match && !recent.some(m => m.id === pick.match) &&
                <option value={pick.match}>{pick.map} · #{pick.match}</option>}
              {recent.map((m, i) => <option key={m.id} value={m.id}>
                {i === 0 ? "Latest · " : ""}{m.map_name} · #{m.id} · {new Date(m.created_at * 1000).toLocaleDateString()}
              </option>)}
            </select>
          </label>
          <label>Or browse a map
            <select value={pick.map} onChange={e => setPick({ map: e.target.value, match: "" })}>
              {maps.map(m => <option key={m}>{m}</option>)}
            </select>
          </label>
        </div>
        <MapRounds key={pick.map + ":" + pick.match} {...pick} />
      </div>
    </>
  );
}

export default function RoundComparison() {
  const query = useRounds<string>("/api/analytics/rounds");
  const recent = useResults();
  if (query.isError && !query.data) return <Failure what="maps" retry={query.refetch} />;
  if (!query.data || recent.isPending) return <p role="status">Loading recent matches…</p>;
  const maps = query.data;
  if (!maps.length) return <p>No completed maps with class history yet.</p>;
  return (
    <>
      <Picker maps={maps} recent={(recent.data ?? []).filter(m => maps.includes(m.map_name))} />
      <details>
        <summary>How rankings work</summary>
        <p>NN rates a single round out of 10. Offense rewards flag work, sentry kills and combat. Defense rewards kills, damage and flag carrier stops, with kill weights adjusted by primary class. Team damage reduces both scores.</p>
        <p>Historical rank and percentile compare rounds on the same map, primary class and side. Percentile shows the share of other rounds beaten, with half credit for ties. The table follows historical rank, so NN ratings can appear out of order.</p>
        <p>For historical offense rankings, flag play accounts for 95% of positive Scout weights, 35% for Medic and 45% for Spy. Combat accounts for the rest. Team damage, team kills and suicides carry penalties. Deaths and K/D have no separate weight for these classes.</p>
        <p>For those offensive rounds, time spent on each class determines its share of the weights and historical benchmarks. If a secondary class lacks a qualifying group, its benchmark comes from the primary class. Other classes use NN v2 weights. Defense and match MVP scoring are unchanged.</p>
        <p>Historical comparisons require at least four active rounds. NN can score one qualifying round. Recorded class time must cover at least 70% of the round. Each round counts once under the most-played class. Exact ties go to the first class alphabetically. Stats include class switches. Team assignments determine offense and defense.</p>
      </details>
    </>
  );
}
