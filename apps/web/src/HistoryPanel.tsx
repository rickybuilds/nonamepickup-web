import { RecentGames } from "./RecentGames";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { type Game, useData, profile, date, signed, compare } from "./players";
import { SupporterGem, Failure } from "./PlayerUI";
import { MapImage } from "./Results";
import { checkRatingsResponse, ratingsRetry } from "./roundRatings";

import s from "./players.module.css";

type Rating = {
  match: string; round: number; side: "Offense" | "Defense"; class: string;
  rating: string;
};

// Visible rows share one request per block of ten matches.
let pending = Promise.resolve();
function loadRatings(matches: string, player: string, signal: AbortSignal) {
  const request = pending.then(async (): Promise<Rating[]> => {
    signal.throwIfAborted();
    const response = await fetch("/api/analytics/history-stars?" + new URLSearchParams({ matches, player }),
      { signal, credentials: "omit" });
    checkRatingsResponse(response);
    const rows = await response.json();
    if (!Array.isArray(rows) || rows.some(r => !r.match)) throw Error("Invalid ratings");
    return rows;
  });
  pending = request.then(() => {}, () => {});
  return request;
}

function HistoryRatings({ game, player, matches }: { game: Game; player: string; matches: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting),
      { rootMargin: "100px" });
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  const { data, isError } = useQuery({
    queryKey: ["history-ratings", matches, player],
    queryFn: ({ signal }) => loadRatings(matches, player, signal),
    enabled: visible,
    staleTime: 300000,
    ...ratingsRetry,
    refetchOnWindowFocus: false,
  });
  return (
    <span className={s.historyRatings} ref={ref}>
      {(["Offense", "Defense"] as const).map(side => {
        const ratings = data?.filter(r => r.match === game.id && r.side === side);
        const info = ratings?.map(r =>
          "R" + r.round + " · " + r.class + " · NN " + r.rating + " / 10").join("\n");
        return (
          <span key={side} title={info || (isError ? "Ratings unavailable" : data ? "No qualifying round" : "Loading")}>
            <small>NN {side}</small>
            {ratings?.length ? ratings.map(r => r.rating).join(" / ") : data || isError ? "—" : "…"}
          </span>
        );
      })}
    </span>
  );
}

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
export function LastTen({ id, name, hidden }: { id: string; name: string; hidden: boolean }) {
  const { data } = useData<Game[]>("player/" + encodeURIComponent(id) + "/recent?limit=15");
  const games = data?.filter(m => m.status === "completed").slice(0, 10).map(m => ({
    match_id: m.id,
    map_name: m.map_name,
    created_at: m.created_at,
    score_blue: m.score_blue,
    score_red: m.score_red,
    result: outcome(m, id),
    is_mvp: m.is_mvp,
    delta: hidden ? undefined : m.delta ?? undefined,
  }));
  if (!games?.length) return null;
  const count = (result: string) => games.filter(g => g.result === result).length;
  const summary = [
    [count("W"), "win", "wins"],
    [count("L"), "loss", "losses"],
    [count("T"), "tie", "ties"],
    [count("—"), "unknown", "unknown"],
    [games.filter(g => g.is_mvp).length, "MVP", "MVPs"],
  ].filter(([n]) => n).map(([n, one, many]) => n + " " + (n === 1 ? one : many));
  return (
    <div className={s.lastTen}>
      <b>Last {games.length}</b>
      <RecentGames name={name} games={games} />
      <small>{summary.join(" · ")}</small>
    </div>
  );
}

type RecordRow = { name: string; id: string; W: number; L: number; T: number };
function winRate(row: RecordRow) {
  return row.W / (row.W + row.L);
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
      (mode === "against" ? winRate(a) - winRate(b) : winRate(b) - winRate(a)) ||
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
  selectedMap,
  id,
  hidden,
  tab,
}: {
  id: string;
  hidden: boolean;
  selectedMap: string;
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
  const games = data.filter(m => m.status === "completed" &&
    (!selectedMap || m.map_name?.trim().toLowerCase() === selectedMap.toLowerCase()));
  if (!games.length) return <p>No completed matches{selectedMap && " on " + selectedMap} in the latest {data.length.toLocaleString()} records.</p>;
  if (tab >= 2)
    return (
      <>
        <p>
          {games.length} completed matches in the latest{" "}
          {data.length.toLocaleString()} records · Records shown from this
          player’s perspective
        </p>
        {tab === 3 && <p>Top 10 per list · 10+ games per pairing. Ties count toward the minimum but don’t affect either percentage.</p>}
        <div className={s.split}>
          {tab === 2 && <section className={s.activityPanel}><Activity games={games} /></section>}
          {(["maps", "with", "against"] as const)
            .filter((k) => (tab === 2 ? k === "maps" : k !== "maps"))
            .map((mode) => {
              const rows = group(games, id, mode);
              if (mode !== "maps") {
                const against = mode === "against";
                return (
                  <section key={mode}>
                    <h2 id={mode}>{against ? "Lowest win rate against" : "Highest win rate together"}</h2>
                    {rows.length ? (
                      <table className={s.pairings} aria-labelledby={mode}>
                        <thead>
                          <tr>
                            <th scope="col">Player</th>
                            <th scope="col">Compare</th>
                            <th scope="col" aria-label="Wins, losses, ties">W–L–T</th>
                            <th scope="col">Win rate</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((row) => (
                            <tr key={row.id}>
                              <td><a href={profile(row.id)} title={row.name}>{row.name}<SupporterGem id={row.id} /></a></td>
                              <td>
                                <a href={compare(id, row.id)} aria-label={"Compare with " + row.name}>
                                  Compare
                                </a>
                              </td>
                              <td>{row.W}–{row.L}–{row.T}<small className={s.pairCount}>{row.W + row.L + row.T} games</small></td>
                              <td>{(winRate(row) * 100).toFixed(1)}%
                                <span className={s.winBar}><span style={{width: winRate(row) * 100 + "%"}} /></span>
                              </td>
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
                      <meter aria-label="Win rate" min={0} max={1} value={winRate(row) || 0} />
                      <span>
                        {row.W}–{row.L}–{row.T} ·{" "}
                        {row.W + row.L
                          ? Math.round(winRate(row) * 100) + "%"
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
      .includes(term.trim().replace(/^#/, "").toLowerCase()),
  );
  return (
    <section className={s.history} data-full={tab === 1} data-private={hidden}>
      <h2>{tab === 0 ? "Recent matches" : "Match history"}{selectedMap && " on " + selectedMap}</h2>
      {tab === 1 && (
        <div className={s.historyFilters}>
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
        </div>
      )}
      <div className={s.matchHead} aria-hidden="true">
        <span>Date / ID</span><span>Map</span><span>Server</span><span>Result</span>
        <span>Blue : Red</span>
        {tab === 1 && <span className={s.historyRatings}><span>NN Offense</span><span>NN Defense</span></span>}
        {!hidden && <span>Elo</span>}
      </div>
      {filtered.slice(0, tab === 0 ? 5 : limit).map((m, index) => (
        <a
          className={s.row + " " + s.historyRow}
          href={"match.html?id=" + encodeURIComponent(m.id)}
          key={m.id}
        >
          <small>{date(m.created_at)}<span className={s.matchId}>#{m.id}</span></small>
          <b>
            <MapImage name={m.map_name} />
            {m.map_name}
          </b>
          <small className={s.server}>{m.server_name || m.serverKey || "—"}</small>
          <span data-result={outcome(m, id)}>
            {outcome(m, id)} {m.is_mvp ? "★ MVP" : ""}
          </span>
          <span>
            <span className={s.blue}>{m.score_blue ?? "—"}</span> :{" "}
            <span className={s.red}>{m.score_red ?? "—"}</span>
          </span>
          {tab === 1 && <HistoryRatings game={m} player={id}
            matches={filtered.slice(index - index % 10, index - index % 10 + 10).map(g => g.id).join(",")} />}
          {!hidden && <strong className={s.matchElo}>
            {m.after ?? "—"}
            {m.after != null && m.delta != null && <small data-result={m.delta > 0 ? "W" : m.delta < 0 ? "L" : ""}> {signed(m.delta)}</small>}
          </strong>}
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
