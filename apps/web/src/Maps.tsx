import { useState, useMemo, useEffect } from "react";
import { useFeed } from "./communityFeeds";
import { profile, compare, date, query, useData } from "./players";
import { SupporterGem, Gem, useSupporters, Failure } from "./PlayerUI";
import { MapImage } from "./Results";
import { MapLayer } from "./MapLayer";
import {
  type Fixture,
  MatchList,
  arena,
  Pager,
  gap,
  includes,
} from "./MatchList";
import h from "./home.module.css";
import p from "./players.module.css";
import s from "./match.module.css";

type Player = {
  id: string;
  player: string;
  gp: number;
  w: number;
  l: number;
  t: number;
  winRate: string;
};
function Directory() {
  const maps = useFeed("mapaverages");
  const [q, set] = useState("");
  const filtered = maps.data?.filter(
    (m) => m.map && m.map.toLowerCase().includes(q.trim().toLowerCase()),
  );
  return (
    <main className={p.page}>
      <div className={p.mast}>
        <div className={h.wrap}>
          <a className={h.label} href="matches.html">
            ← Match archive
          </a>
          <h1>
            Map <em>directory</em>
          </h1>
        </div>
      </div>
      <div className={h.wrap}>
        <div className={s.tools}>
          <input
            type="search"
            value={q}
            aria-label="Find a map"
            placeholder="Find a map"
            onChange={(e) => set(e.target.value)}
          />
          <span>{filtered?.length} {filtered?.length === 1 ? "map" : "maps"}</span>
        </div>
        {maps.isError ? (
          <Failure what="maps" retry={maps.refetch} />
        ) : !filtered ? (
          <p>Loading maps…</p>
        ) : !filtered.length ? (
          <p>No matching maps.</p>
        ) : (
          <div className={s.gallery}>
            {filtered.map((m) => (
              <a key={m.map} href={arena(m.map)}>
                <MapImage name={m.map} />
                <strong>{m.map}</strong>
                <small>
                  {m.games} {m.games === 1 ? "match" : "matches"} · {m.avgScorePerTeam ?? "—"} points per team
                </small>
              </a>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
function Pairs({ games }: { games: Fixture[] }) {
  type Member = Fixture["blueTeam"][number];
  function count(duos: boolean) {
    const pairs = new Map<string, { a: Member; b: Member; n: number }>();
    function add(a: Member, b: Member) {
      if (!a.id || !b.id || a.id === b.id) return;
      const key = [a.id, b.id].sort().join("|");
      const pair = pairs.get(key) ?? { a, b, n: 0 };
      pair.n++;
      pairs.set(key, pair);
    }
    for (const m of games) {
      if (duos) {
        const team =
          m.winner === "BLUE"
            ? m.blueTeam
            : m.winner === "RED"
              ? m.redTeam
              : [];
        team.forEach((a, i) => team.slice(i + 1).forEach((b) => add(a, b)));
      } else m.blueTeam.forEach((a) => m.redTeam.forEach((b) => add(a, b)));
    }
    return [...pairs.values()].sort((x, y) => y.n - x.n).slice(0, 8);
  }
  return (
    <div className={p.split}>
      {[false, true].map((duos) => (
        <section key={String(duos)}>
          <h2>{duos ? "Winning duos" : "Frequent opponents"}</h2>
          {count(duos).map(({ a, b, n }) => (
            <a className={s.pair} key={a.id + b.id} href={compare(a.id, b.id)}>
              <strong>
                {a.name}<SupporterGem id={a.id} /> {duos ? "+" : "vs"} {b.name}<SupporterGem id={b.id} />
              </strong>
              <small>
                {n} {duos ? "wins" : "games"}
              </small>
            </a>
          ))}
        </section>
      ))}
    </div>
  );
}
function Records({ players }: { players: Player[] }) {
  const supporters = useSupporters();
  const [q, set] = useState(""),
    [sort, order] = useState("Wins"),
    [minimum, min] = useState(1);
  const rows = players
    .filter(
      (p) =>
        p.gp >= minimum &&
        p.player.toLowerCase().includes(q.trim().toLowerCase()),
    )
    .sort((a, b) =>
      sort === "Games"
        ? b.gp - a.gp
        : sort === "Win rate"
          ? Number(b.winRate) - Number(a.winRate) || b.gp - a.gp
          : b.w - a.w,
    );
  return (
    <>
      <div className={s.tools}>
        <input
          aria-label="Find player"
          placeholder="Find a player"
          type="search"
          value={q}
          onChange={(e) => set(e.target.value)}
        />
        <select
          aria-label="Sort players"
          value={sort}
          onChange={(e) => order(e.target.value)}
        >
          <option>Wins</option>
          <option>Games</option>
          <option>Win rate</option>
        </select>
        <select
          aria-label="Minimum games"
          value={minimum}
          onChange={(e) => min(Number(e.target.value))}
        >
          {[1, 5, 10, 25].map((n) => (
            <option value={n} key={n}>
              {n}+ games
            </option>
          ))}
        </select>
      </div>
      <div className={p.scroll}>
        <table className={s.table}>
          <thead>
            <tr>
              <th>Player</th>
              <th>Games</th>
              <th>Wins</th>
              <th>Losses</th>
              <th>Ties</th>
              <th>Win %</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <th>
                  <a href={profile(row.id)}>
                    {row.player} {supporters?.has(row.id) && <Gem />}
                  </a>
                </th>
                <td>{row.gp}</td>
                <td>{row.w}</td>
                <td>{row.l}</td>
                <td>{row.t}</td>
                <td>{row.w + row.l ? row.winRate + "%" : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && <p>No players found.</p>}
    </>
  );
}
function MapProfile({ name }: { name: string }) {
  const path = "map/" + encodeURIComponent(name);
  const players = useData<Player[]>(path + "/players");
  const matches = useData<Fixture[]>(path + "/matches?limit=5000");
  const [tab, select] = useState("Matches"),
    [page, go] = useState(1),
    [q, set] = useState("");
  const completed = useMemo(
    () => matches.data?.filter((m) => m.status === "completed") ?? [],
    [matches.data],
  );
  const scored = completed.filter((m) => gap(m) != null);
  const avg = scored.length
    ? (
        scored.reduce((sum, m) => sum + m.score_blue! + m.score_red!, 0) /
        2 /
        scored.length
      ).toFixed(1)
    : "—";
  const rows = matches.data?.filter((m) => includes(m, q)) ?? [];
  const most = players.data?.reduce<Player | undefined>(
    (best, p) => (!best || p.gp > best.gp ? p : best),
    undefined,
  );
  useEffect(() => {
    document.title = name + " · NoName Pickups";
  }, [name]);
  return (
    <main className={p.page}>
      <div className={s.hero}>
        <MapImage name={name} />
        <div className={h.wrap}>
          <a href="map.html" className={h.label}>
            ← Map directory
          </a>
          <h1>{name}</h1>
          {completed.length > 0 && (
            <p>
              History shown from {date(completed.at(-1)!.created_at)} ·{" "}
              {players.data?.length ?? "—"} players
            </p>
          )}
          {most && (
            <a href={profile(most.id)}>
              Most games · {most.player}<SupporterGem id={most.id} /> ({most.gp}) →
            </a>
          )}
        </div>
      </div>
      <div className={h.wrap}>
        {matches.isError ? (
          <Failure what="match history" retry={matches.refetch} />
        ) : !matches.data ? (
          <p>Loading map…</p>
        ) : (
          <>
            <div className={s.summary}>
              {Object.entries({
                Completed: completed.length,
                "Points / team": avg,
                "Blue wins": completed.filter((m) => m.winner === "BLUE")
                  .length,
                "Red wins": completed.filter((m) => m.winner === "RED").length,
                Ties: completed.filter((m) => m.winner === "TIE").length,
              }).map(([key, v]) => (
                <div key={key}>
                  <small>{key}</small>
                  <strong>{v}</strong>
                </div>
              ))}
            </div>
            {matches.data.length >= 5000 && (
              <p>History limited to the latest 5,000 matches.</p>
            )}
            {!matches.data.length && (
              <p>No match history found for this map.</p>
            )}
            {matches.data.length > 0 && /^[a-z0-9_-]{1,64}$/i.test(name) && (
              <MapLayer />
            )}
            <div className={p.tabs}>
              {["Matches", "Players", "Rivalries"].map((t) => (
                <button
                  key={t}
                  aria-pressed={tab === t}
                  onClick={() => select(t)}
                >
                  {t}
                </button>
              ))}
            </div>
            {tab === "Players" ? (
              players.isError ? (
                <Failure what="map standings" retry={players.refetch} />
              ) : players.data ? (
                <Records players={players.data} />
              ) : (
                <p>Loading players…</p>
              )
            ) : tab === "Rivalries" ? (
              <Pairs games={completed} />
            ) : (
              <>
                <div className={s.tools}>
                  <input
                    type="search"
                    placeholder="Player or match ID"
                    aria-label="Filter map matches"
                    value={q}
                    onChange={(e) => {
                      set(e.target.value);
                      go(1);
                    }}
                  />
                  <span>{rows.length} {rows.length === 1 ? "match" : "matches"}</span>
                </div>
                <MatchList rows={rows.slice((page - 1) * 12, page * 12)} />
                <Pager
                  page={page}
                  total={Math.ceil(rows.length / 12)}
                  move={(n) => {
                    go(n);
                    window.scrollTo(0, 0);
                  }}
                />
              </>
            )}
          </>
        )}
      </div>
    </main>
  );
}
export default function Maps() {
  const name = query.get("map");
  return name ? <MapProfile name={name} /> : <Directory />;
}
