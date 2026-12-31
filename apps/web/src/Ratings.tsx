import { useState } from "react";
import { SupporterGem, Failure, Gem, useSupporters } from "./PlayerUI";
import { profile } from "./players";
import { fmt, signed, label, useReport, Bars } from "./ReportUI";
import s from "./analysis.module.css";
type Person = {
  id: string;
  profileId?: string;
  player: string;
  games: number;
  scored: number;
  conceded: number;
  offense: number;
  defense: number;
  net: number;
};
type Observation = {
  matchId: string;
  createdAt: number;
  blueCaps: number;
  redCaps: number;
  conceded: number;
  playerIds?: string[];
  roundNum?: number;
};
type Sample = {
  games: number;
  average?: number;
  baseline?: number;
  players: Person[];
  observations: Observation[];
};
type Capture = Sample & { map: string };
type Defense = {
  maps: { map: string; classes: Record<string, Sample> }[];
  classes: { id: string; label: string }[];
  reason: string;
};
type Column = Exclude<keyof Person, "id" | "profileId" | "player">;
function Trend({
  rows,
  base,
  defense,
}: {
  rows: Observation[];
  base: number;
  defense: boolean;
}) {
  const values = rows.map((o) =>
    defense ? o.conceded : (o.blueCaps + o.redCaps) / 2,
  );
  if (!values.length) return <p>No observations available.</p>;
  const distribution = defense
    ? values
    : rows.flatMap((o) => [o.blueCaps, o.redCaps]);
  const bins = Array.from(
    { length: 11 },
    (_, i) => distribution.filter((n) => (i === 10 ? n >= 10 : n === i)).length,
  );
  const high = Math.max(1, base, ...values);
  const y = (v: number) => 148 - (v / high) * 138;
  const points = (rolling: boolean) =>
    values
      .map((v, i) => {
        const window = values.slice(Math.max(0, i - 4), i + 1);
        return (
          (i * 500) / Math.max(1, values.length - 1) +
          "," +
          y(rolling ? window.reduce((a, b) => a + b, 0) / window.length : v)
        );
      })
      .join(" ");
  const [cursor, set] = useState<number>();
  const i = Math.min(cursor ?? values.length - 1, values.length - 1),
    o = rows[i];
  return (
    <details open className={s.charts}>
      <summary>Map trends and distribution</summary>
      <div className={s.grid}>
        <section>
          <h3>
            {defense ? "Conceded per team-round" : "Average captures per team"}
          </h3>
          <svg
            viewBox="0 0 500 160"
            role="img"
            aria-label="Results in order with a trailing five average and map baseline"
          >
            <line
              x1="0"
              x2="500"
              y1={y(base)}
              y2={y(base)}
              stroke="#adbbcb"
              strokeDasharray="6 5"
            />
            <polyline
              points={points(false)}
              stroke="#79bbff"
              fill="none"
              strokeWidth="1.6"
            />
            <polyline
              points={points(true)}
              stroke="#ff9e51"
              fill="none"
              strokeWidth="3"
            />
            <circle
              cx={(i * 500) / Math.max(1, values.length - 1)}
              cy={y(values[i])}
              fill="white"
              r="5"
            />
          </svg>
          <input
            type="range"
            min={0}
            max={values.length - 1}
            value={i}
            aria-label="Inspect result"
            onChange={(e) => set(+e.target.value)}
          />
          <p>
            <a href={"match.html?id=" + encodeURIComponent(o.matchId)}>
              #{o.matchId} ↗
            </a>{" "}
            {defense
              ? "R" + o.roundNum + " · " + o.conceded + " conceded"
              : "Blue " + o.blueCaps + " · Red " + o.redCaps}
          </p>
          <small>
            Blue shows each result. Orange averages up to five recent results.
            Dashes mark the baseline.
          </small>
        </section>
        <section>
          <h3>
            {defense
              ? "Team-rounds by captures conceded"
              : "Team results by captures scored"}
          </h3>
          <Bars items={bins.map((n, i) => [i === 10 ? "10+" : String(i), n])} />
          <small>
            {fmt(distribution.length)} team results. Each counts once,
            regardless of roster size.
          </small>
        </section>
      </div>
    </details>
  );
}
export default function Ratings({ defense }: { defense: boolean }) {
  const { data, isError, refetch } = useReport<Capture[] | Defense>(
    "/api/stats/" + (defense ? "defense" : "capture") + "-ratings",
    defense ? "Defense" : "Capture",
  );
  const [arena, setMap] = useState(""),
    [role, setRole] = useState("soldier"),
    [minimum, setMin] = useState(5),
    [q, setQ] = useState(""),
    [selected, pick] = useState("");
  const [sort, setSort] = useState<Column>(defense ? "defense" : "net"),
    [asc, reverse] = useState(false);
  const supporters = useSupporters();
  if (!data)
    return isError ? (
      <Failure what="ratings" retry={refetch} />
    ) : (
      <p role="status">Loading ratings…</p>
    );
  const report = data.report;
  const maps = Array.isArray(report) ? report : report.maps;
  const map = maps.find((m) => m.map === arena) || maps[0];
  if (!map) return <p>No eligible maps yet.</p>;
  const sample = "classes" in map ? map.classes?.[role] : map;
  const base = sample?.baseline ?? sample?.average;
  const cols: Column[] = defense
    ? ["games", "conceded", "defense"]
    : ["games", "scored", "conceded", "offense", "defense", "net"];
  const all = (sample?.players ?? [])
    .filter((p) => p.games >= minimum)
    .sort(
      (a, b) =>
        (asc ? 1 : -1) * (a[sort] - b[sort]) ||
        a.player.localeCompare(b.player),
    );
  const rows = all.filter((p) =>
    p.player.toLowerCase().includes(q.trim().toLowerCase()),
  );
  const focus = rows.find((p) => p.id === selected) || rows[0];
  const person = (p: Person) => {
    const id = defense ? p.profileId : p.id;
    return id ? (
      <a href={profile(id)}>
        {p.player} {supporters?.has(String(id)) && <Gem />}
      </a>
    ) : (
      p.player
    );
  };
  const unit = defense ? "rounds" : "games";
  return (
    <>
      <h2>{defense ? "Estimated defense ratings" : "Capture ratings"}</h2>
      <p>
        {defense
          ? "Each class uses its own map baseline. Recorded role and class time estimate participation. Continuous class intervals are unavailable."
          : "Only games with complete, linked capture stats count. Offense measures team captures above average. Defense measures captures prevented against that average. Net is scored minus conceded."}
      </p>
      {(isError || data.stale) && (
        <p>
          Showing cached results.{" "}
          <button onClick={() => refetch()}>Refresh</button>
        </p>
      )}
      <div className={s.controls}>
        <label>
          Map
          <select value={map.map} onChange={(e) => setMap(e.target.value)}>
            {maps.map((m) => (
              <option key={m.map}>{m.map}</option>
            ))}
          </select>
        </label>
        {!Array.isArray(report) && (
          <label>
            Class
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              {report.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Minimum {unit}
          <select value={minimum} onChange={(e) => setMin(+e.target.value)}>
            {[1, 5, 10, 25, 50].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          Player
          <input
            type="search"
            placeholder="Find a player"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
      </div>
      {base == null || !sample?.games ? (
        <p>No eligible {unit} for this selection.</p>
      ) : (
        <>
          <p>
            <a href={"map.html?map=" + encodeURIComponent(map.map)}>
              {map.map} ↗
            </a>{" "}
            · {fmt(sample.games)} {defense ? "team-rounds" : "games"} · Baseline{" "}
            {fmt(base)} captures per {defense ? "round" : "team per game"}
          </p>
          {focus ? (
            <>
              <div className={s.focus}>
                <h3>{person(focus)}</h3>
                <div>
                  Defense <b>{signed(focus.defense)}</b> = {fmt(base)} baseline
                  − {fmt(focus.conceded)} conceded{" "}
                  {defense ? null : (
                    <>
                      {" "}
                      · Offense <b>{signed(focus.offense)}</b> ={" "}
                      {fmt(focus.scored)} scored − {fmt(base)} baseline
                    </>
                  )}
                </div>
              </div>
              <div
                className={s.scroll}
                tabIndex={0}
                role="region"
                aria-label="Player ratings"
              >
                <table>
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Player</th>
                      {cols.map((k) => (
                        <th
                          key={k}
                          aria-sort={
                            sort === k
                              ? asc
                                ? "ascending"
                                : "descending"
                              : "none"
                          }
                        >
                          <button
                            onClick={() => {
                              reverse(sort === k ? !asc : k === "conceded");
                              setSort(k);
                              pick("");
                            }}
                          >
                            {k === "games" ? label(unit) : label(k)}
                            {sort === k ? (asc ? " ↑" : " ↓") : ""}
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((p) => (
                      <tr key={p.id} data-active={p === focus}>
                        <td>{all.indexOf(p) + 1}</td>
                        <td>
                          <button
                            aria-pressed={p === focus}
                            onClick={() => pick(p.id)}
                          >
                            {p.player}<SupporterGem id={p.id} />
                          </button>
                        </td>
                        {cols.map((k) => (
                          <td
                            key={k}
                            data-tone={
                              ["net", "defense", "offense"].includes(k)
                                ? Math.sign(p[k])
                                : 0
                            }
                          >
                            {["net", "defense", "offense"].includes(k)
                              ? signed(p[k])
                              : fmt(p[k])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p>
              No players match. Try a lower minimum or clear the player search.
            </p>
          )}
          <Trend
            key={map.map + role}
            rows={sample.observations}
            base={base}
            defense={defense}
          />
        </>
      )}
    </>
  );
}
