import { useState } from "react";
import { type Game, useData, profile, date, signed, compare } from "./players";
import { Failure } from "./PlayerUI";
import { MapImage } from "./Results";

import s from "./players.module.css";

function team(m: Game, id: string) {
  return m.blueTeam.some((p) => p.id === id)
    ? "BLUE"
    : m.redTeam.some((p) => p.id === id)
      ? "RED"
      : null;
}
function outcome(m: Game, id: string) {
  const side = team(m, id);
  if (!side) return "—";
  return m.winner === "TIE"
    ? "T"
    : !["BLUE", "RED"].includes(m.winner)
      ? "—"
      : m.winner === side
        ? "W"
        : "L";
}
export function LastTen({ id }: { id: string }) {
  // Share the overview history request, including room for admin adjustments.
  const { data } = useData<Game[]>("player/" + encodeURIComponent(id) + "/recent?limit=15");
  const matches = data?.filter(m => m.status === "completed").slice(0, 10);
  if (!matches?.length) return null;
  return (
    <span className={s.lastTen}>
      Last {matches.length}
      <span className={s.form} aria-label="Recent results, newest first">
        {matches.map(m => {
          const result = outcome(m, id);
          const score = m.score_blue == null || m.score_red == null ? "" :
            team(m, id) === "RED" ? m.score_red + "–" + m.score_blue : m.score_blue + "–" + m.score_red;
          const label = [result, m.map_name, score, date(m.created_at), m.is_mvp && "MVP"]
            .filter(Boolean).join(" · ");
          return (
            <a key={m.id} href={"match.html?id=" + encodeURIComponent(m.id)}
              title={label} aria-label={label} data-result={result}>
              {result}{m.is_mvp && <sup>★</sup>}
            </a>
          );
        })}
      </span>
    </span>
  );
}

type RecordRow = { name: string; id: string; W: number; L: number; T: number };
function rate(row: RecordRow, mode: "maps" | "with" | "against") {
  return (mode === "against" ? row.L : row.W) / (row.W + row.L);
}

function group(games: Game[], id: string, mode: "maps" | "against" | "with") {
  const rows = new Map<string, RecordRow>();
  for (const game of games) {
    const result = outcome(game, id);
    if (result === "—") continue;
    const blue = team(game, id) === "BLUE";
    const members =
      mode === "maps"
        ? [{ id: game.map_name, name: game.map_name }]
        : blue === (mode === "with")
          ? game.blueTeam
          : game.redTeam;
    for (const p of members) {
      if (!p.id || p.id === id) continue;
      const row = rows.get(p.id) ?? { ...p, W: 0, L: 0, T: 0 };
      row[result]++;
      rows.set(p.id, row);
    }
  }
  const count = (row: RecordRow) => row.W + row.L + row.T;
  const all = [...rows.values()];
  if (mode === "maps") return all.sort((a, b) => count(b) - count(a));
  return all
    .filter((row) => count(row) >= 10 && row.W + row.L > 0)
    .sort((a, b) =>
      rate(b, mode) - rate(a, mode) ||
      count(b) - count(a) ||
      (a.name || a.id).localeCompare(b.name || b.id)
    )
    .slice(0, 10);
}
function Activity({ games }: { games: Game[] }) {
  const grid = Array.from({ length: 7 }, () => Array<number>(12).fill(0));
  for (const game of games) {
    const d = new Date(game.created_at * 1000);
    if (Number.isFinite(+d)) grid[d.getDay()][Math.floor(d.getHours() / 2)]++;
  }
  const max = Math.max(...grid.flat(), 1);
  return (
    <>
      <h2>Activity</h2>
      <p>Matches by local start time · Two-hour intervals</p>
      <div className={s.heat}>
        <span />
        {grid[0].map((_, i) => (
          <small key={i}>{i * 2}</small>
        ))}
        {grid.map((cells, d) => (
          <div key={d}>
            <small>
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d]}
            </small>
            {cells.map((n, i) => (
              <span
                key={i}
                title={n + " matches"}
                style={{
                  background:
                    "rgb(255 158 81 / " + (0.05 + (0.9 * n) / max) + ")",
                }}
              >
                {n || ""}
              </span>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}
export function HistoryPanel({
  id,
  hidden,
  tab,
}: {
  id: string;
  hidden: boolean;
  tab: number;
}) {
  const [result, setResult] = useState("");
  const [term, search] = useState(""),
    [limit, more] = useState(20);
  const { data, isError, refetch } = useData<Game[]>(
    "player/" +
      encodeURIComponent(id) +
      "/recent?limit=" +
      (tab === 0 ? 15 : 5000),
  );
  if (!data)
    return isError ? (
      <Failure retry={refetch} what="match history" />
    ) : (
      <p>Loading matches…</p>
    );
  const games = data.filter((m) => m.status === "completed");
  if (!games.length) return <p>No completed matches.</p>;
  if (tab >= 2)
    return (
      <>
        <p>
          {games.length} completed matches in the latest{" "}
          {data.length.toLocaleString()} records · Records shown from this
          player’s perspective
        </p>
        {tab === 2 && <Activity games={games} />}
        {tab === 3 && <p>Top 10 per list · 10+ games per pairing. Ties count toward the minimum but don’t affect either percentage.</p>}
        <div className={tab === 3 ? s.split : ""}>
          {(["maps", "with", "against"] as const)
            .filter((k) => (tab === 2 ? k === "maps" : k !== "maps"))
            .map((mode) => {
              const rows = group(games, id, mode);
              if (mode !== "maps") {
                const against = mode === "against";
                return (
                  <section key={mode}>
                    <h2 id={mode}>{against ? "Highest loss rate against" : "Highest win rate together"}</h2>
                    {rows.length ? (
                      <table className={s.pairings} aria-labelledby={mode}>
                        <thead>
                          <tr>
                            <th scope="col">Player</th>
                            <th scope="col" aria-label="Compare" />
                            <th scope="col" aria-label="Wins">W</th>
                            <th scope="col" aria-label="Losses">L</th>
                            <th scope="col" aria-label="Ties">T</th>
                            <th scope="col">{against ? "Loss rate" : "Win rate"}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((row) => (
                            <tr key={row.id}>
                              <td><a href={profile(row.id)} title={row.name}>{row.name}</a></td>
                              <td>
                                <a href={compare(id, row.id)} aria-label={"Compare with " + row.name}>
                                  Compare
                                </a>
                              </td>
                              <td>{row.W}</td>
                              <td>{row.L}</td>
                              <td>{row.T}</td>
                              <td>{Math.round(rate(row, mode) * 100)}%</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : <p>No qualifying records yet.</p>}
                  </section>
                );
              }
              return <section key={mode}>
                <h2>Map records</h2>
                <div className={s.between}>
                  <small>Map</small>
                  <small>W–L–T / Win rate</small>
                </div>
                {!rows.length && <p>No qualifying records yet.</p>}
                {rows.map((row) => (
                    <div className={s.bar} key={row.id}>
                      <a href={"map.html?map=" + encodeURIComponent(row.id)}>
                        <MapImage name={row.id} />
                        {row.name}
                      </a>
                      <span />
                      <span>
                        {row.W}–{row.L}–{row.T} ·{" "}
                        {row.W + row.L
                          ? Math.round(rate(row, mode) * 100) + "%"
                          : "—"}
                      </span>
                    </div>
                  ))}
              </section>;
            })}
        </div>
      </>
    );
  const filtered = games.filter((m) =>
    (tab !== 1 || !result || outcome(m, id) === result) &&
    [
      m.map_name,
      m.id,
      m.server_name,
      ...m.blueTeam.concat(m.redTeam).map((p) => p.name),
    ]
      .join(" ")
      .toLowerCase()
      .includes(term.trim().toLowerCase()),
  );
  return (
    <section>
      <h2>{tab === 0 ? "Recent matches" : "Match history"}</h2>
      {tab === 1 && (
        <>
        <select className={s.field} aria-label="Match outcome" value={result} onChange={e => { setResult(e.target.value); more(20); }}>
          <option value="">All outcomes</option>
          <option value="W">Wins</option><option value="L">Losses</option><option value="T">Ties</option>
        </select>
        <input
          className={s.field}
          aria-label="Filter match history"
          placeholder="Player, map, server or match ID"
          type="search"
          value={term}
          onChange={(e) => {
            search(e.target.value);
            more(20);
          }}
        />
        <small>{filtered.length.toLocaleString()} results{data.length >= 5000 && " · latest 5,000 only"}</small>
        </>
      )}
      {filtered.slice(0, tab === 0 ? 5 : limit).map((m) => (
        <a
          className={s.row}
          href={"match.html?id=" + encodeURIComponent(m.id)}
          key={m.id}
        >
          <small>{date(m.created_at)}</small>
          <b>
            <MapImage name={m.map_name} />
            {m.map_name}
          </b>
          <span data-result={outcome(m, id)}>
            {outcome(m, id)} {m.is_mvp ? "★ MVP" : ""}
          </span>
          <span>
            <span className={s.blue}>{m.score_blue ?? "—"}</span> :{" "}
            <span className={s.red}>{m.score_red ?? "—"}</span>
          </span>
          <strong>
            {!hidden && m.after != null ? signed(m.delta) + " Elo" : ""}
          </strong>
        </a>
      ))}
      {!filtered.length && <p>No matching games.</p>}
      {tab === 1 && filtered.length > limit && (
        <button className={s.cta} onClick={() => more(limit + 30)}>
          Show more · {filtered.length - limit} remaining
        </button>
      )}
    </section>
  );
}
