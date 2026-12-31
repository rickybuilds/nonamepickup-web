import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { MapImage } from "./Results";
import { ArrowDownUp, ArrowLeftRight, Search } from "lucide-react";
import {
  matches,
  compare,
  date,
  profile,
  signed,
  usePlayers,
  type Standing,
} from "./players";
import { Gem, Avatar, Failure, Line, Name, useSupporters } from "./PlayerUI";
import h from "./home.module.css";
import s from "./players.module.css";

const medals = import.meta.glob<string>(
  "../../../assets/images/icons/webp/nn-rank-*.webp",
  { eager: true, import: "default" },
);
const rate = (p: Standing) =>
  p.wins + p.losses ? (p.wins * 100) / (p.wins + p.losses) : null;
function percent(p: Standing) {
  const value = rate(p);
  return value == null ? "—" : value.toFixed(1) + "%";
}
function streak(p: Standing) {
  let wins = 0;
  for (let i = p.recent_form.length - 1; i >= 0 && p.recent_form[i].result === "W"; i--)
    wins++;
  return wins;
}

type Game = Standing["recent_form"][number];
function RecentGames({ player }: { player: Standing }) {
  const [preview, show] = useState<{ game: Game; rect: DOMRect } | null>(null);
  useEffect(() => {
    if (!preview) return;
    const close = () => show(null);
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", escape);
    };
  }, [preview]);
  const game = preview?.game;
  return (
    <div className={s.form}>
      {[...player.recent_form].reverse().map((f, i) => {
        const content = <>{f.result}{f.is_mvp && <sup>★</sup>}</>;
        if (!f.match_id) return <span key={i} data-result={f.result}>{content}</span>;
        const open = (el: HTMLElement) => show({ game: f, rect: el.getBoundingClientRect() });
        return (
          <a key={f.match_id} data-result={f.result}
            href={"match.html?id=" + encodeURIComponent(f.match_id)}
            aria-label={[
              player.player, f.result, f.map_name, f.match_id,
              f.score_blue != null && f.score_red != null && `Blue ${f.score_blue} Red ${f.score_red}`,
              f.created_at && date(f.created_at),
              f.delta != null && signed(f.delta) + " Elo",
              f.is_mvp && "MVP",
            ].filter(Boolean).join(", ")}
            onPointerEnter={e => { if (e.pointerType !== "touch") open(e.currentTarget); }}
            onPointerLeave={() => show(null)}
            onFocus={e => open(e.currentTarget)} onBlur={() => show(null)}
          >{content}</a>
        );
      })}
      {preview && game && createPortal(
        <div className={s.gamePreview} aria-hidden="true" style={{
          left: Math.max(8, Math.min(preview.rect.left - 106, window.innerWidth - 244)),
          ...(preview.rect.top > window.innerHeight / 2
            ? { bottom: window.innerHeight - preview.rect.top + 10 }
            : { top: preview.rect.bottom + 10 }),
        }}>
          {game.map_name && <MapImage name={game.map_name} />}
          <b>{game.map_name} · #{game.match_id}</b>
          {game.score_blue != null && game.score_red != null &&
            <span>Blue {game.score_blue} – {game.score_red} Red</span>}
          <span>{game.created_at && date(game.created_at)} · {signed(game.delta ?? null)} Elo {game.is_mvp && "★ MVP"}</span>
        </div>, document.body
      )}
    </div>
  );
}
const sorts = {
  Elo: (p: Standing) => p.elo,
  Trend: (p: Standing) => (p.elo_trend.length ? p.elo_delta_recent : null),
  Games: (p: Standing) => p.games,
  "Win %": (p: Standing) => (p.is_active ? rate(p) : null),
};
type Sort = keyof typeof sorts;
export default function Standings() {
  const { data, isError, refetch } = usePlayers();
  const supporters = useSupporters();
  const [term, search] = useState("");
  const [active, toggle] = useState(false);
  const [minimum, setMinimum] = useState(10);
  const [sort, order] = useState<Sort>("Elo");
  const [desc, reverse] = useState(true);
  const rows = data?.ranked ?? [];
  const filtered = rows
    .filter((p) => p.games >= minimum && matches(p, term) && (!active || p.is_active))
    .sort((a, b) => {
      const val = sorts[sort],
        x = val(a),
        y = val(b);
      return x == null
        ? Number(y != null)
        : y == null
          ? -1
          : desc
            ? y - x
            : x - y;
    });
  const others = term.trim() && minimum === 10
    ? (data?.all.filter(
        (p) =>
          !data.ranks.has(p.id) && matches(p, term) && (!active || p.is_active),
      ) ?? [])
    : [];
  const playing = rows.filter((p) => p.is_active);
  const highlights = [
    {
      label: "Best active win %",
      p: playing
        .filter((p) => rate(p) != null)
        .sort((a, b) => rate(b)! - rate(a)! || b.games - a.games)[0],
      value: percent,
    },
    {
      label: "Wins · active",
      p: [...playing].sort((a, b) => b.wins - a.wins)[0],
      value: (p: Standing) => p.wins,
    },
    {
      label: "Best Elo trend",
      p: playing.filter(p => (p.elo_delta_recent ?? 0) > 0)
        .sort((a, b) => b.elo_delta_recent! - a.elo_delta_recent!)[0],
      value: (p: Standing) => signed(p.elo_delta_recent),
    },
    {
      label: "Win streak",
      p: playing.filter(p => streak(p) > 0).sort((a, b) => streak(b) - streak(a))[0],
      value: (p: Standing) => streak(p) === 10 ? "10+" : streak(p),
    },
  ];
  function heading(key: Sort) {
    return (
      <th
        aria-sort={sort === key ? (desc ? "descending" : "ascending") : "none"}
      >
        <button
          onClick={() => {
            reverse(sort === key ? !desc : true);
            order(key);
          }}
        >
          {key} {sort === key ? desc ? "↓" : "↑" : <ArrowDownUp size={12} />}
        </button>
      </th>
    );
  }
  return (
    <main className={s.page}>
      <div className={s.mast}>
        <div className={h.wrap}>
          <div className={h.label}>Players / All time</div>
          <div className={s.between}>
            <h1>
              Elo <em>leaderboard</em>
            </h1>
            <a className={s.cta} href="compare.html">
              <ArrowLeftRight size={16} /> Compare players
            </a>
          </div>
          <p>
            {data && rows.length + " ranked players · "}10+ matches · Public Elo
            {data &&
              data.all.length >= 2000 &&
              " · First 2,000 entries. Use header search for all players."}
          </p>
        </div>
      </div>
      <div className={h.wrap}>
        {isError ? (
          <Failure retry={refetch} what="the standings" />
        ) : !data ? (
          <p>Loading standings…</p>
        ) : (
          <>
            <section className={s.stage} aria-label="Elo leaders">
              <div className={s.podium}>
                {rows.slice(0, 3).map((p, i) => (
                  <a key={p.id} href={profile(p.id)}>
                    <img
                      className={s.medal}
                      src={
                        medals[
                          "../../../assets/images/icons/webp/nn-rank-" +
                            (i + 1) +
                            ".webp"
                        ]
                      }
                      alt={"Rank " + (i + 1)}
                    />
                    <Avatar person={p} name={p.player} />
                    <b>
                      {p.player} {supporters?.has(p.id) && <Gem />}
                    </b>
                    <strong>
                      {p.elo?.toLocaleString()} <small>Elo</small>
                    </strong>
                    <small>
                      {p.elo_delta_recent != null && (
                        <span className={s.change} data-down={p.elo_delta_recent < 0}>
                          {signed(p.elo_delta_recent)}
                        </span>
                      )}
                      {p.games} games ·{" "}
                      {p.is_active && rate(p) != null
                        ? percent(p) + " wins"
                        : p.is_active
                          ? "—"
                          : "Inactive"}
                    </small>
                  </a>
                ))}
              </div>
              <div className={s.highlights}>
                <h2>Ranked highlights</h2>
                {highlights.map(
                  ({ label, p, value }) =>
                    p && (
                      <a key={label} href={profile(p.id)}>
                        <small>{label}</small>
                        <b>
                          {p.player} {supporters?.has(p.id) && <Gem />}
                        </b>
                        <strong>{value(p)}</strong>
                      </a>
                    ),
                )}
              </div>
            </section>
            <div className={s.tools}>
              <label className={h.search}>
                <Search size={18} />
                <input
                  type="search"
                  placeholder="Find a player, Steam name or ID"
                  aria-label="Search all players"
                  value={term}
                  onChange={(e) => search(e.target.value)}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => toggle(e.target.checked)}
                />{" "}
                Active only
              </label>
              <label className={s.minimum}>
                Minimum games
                <select value={minimum} onChange={e => setMinimum(Number(e.target.value))}>
                  {[10, 25, 50, 100, 250, 500].map(n => <option key={n} value={n}>{n}+</option>)}
                </select>
              </label>
              <small>{filtered.length} ranked</small>
            </div>
            {others.length > 0 && (
              <section className={s.other}>
                <small>Outside the standings</small>
                {others.map((p) => (
                  <Name key={p.id} person={p} support={supporters?.has(p.id)} />
                ))}
              </section>
            )}
            <div className={s.scroll}>
              <table className={s.board}>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Player</th>
                    {heading("Elo")}
                    {heading("Trend")}
                    {heading("Games")}
                    {heading("Win %")}
                    <th>W–L–T</th>
                    <th>Last 10</th>
                    <th>Compare</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((p) => (
                    <tr key={p.id}>
                      <td>{data.ranks.get(p.id)}</td>
                      <td>
                        <Name person={p} support={supporters?.has(p.id)} />
                      </td>
                      <td>
                        <strong>{p.elo?.toLocaleString()}</strong>
                      </td>
                      <td>
                        {p.elo_trend.length ? (
                          <span
                            className={s.trend}
                            title={`Elo change over ${p.elo_trend.length} games: ${signed(p.elo_delta_recent)}`}
                            data-down={(p.elo_delta_recent ?? 0) < 0}
                          >
                            <Line values={p.elo_trend} />
                            {signed(p.elo_delta_recent)}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>{p.games}</td>
                      {p.is_active ? (
                        <>
                          <td>{rate(p) == null ? "—" : <>
                            {percent(p)}
                            <span className={s.winBar}><span style={{ width: rate(p) + "%" }} /></span>
                          </>}</td>
                          <td>
                            {p.record}
                            {p.games > p.wins + p.losses + p.ties && (
                              <small> · {p.games - p.wins - p.losses - p.ties} unknown</small>
                            )}
                          </td>
                          <td>
                            <RecentGames player={p} />
                          </td>
                        </>
                      ) : (
                        <td colSpan={3}>
                          <small>Inactive</small>
                        </td>
                      )}
                      <td>
                        <a
                          aria-label={"Compare " + p.player}
                          href={compare(p.id)}
                        >
                          <ArrowLeftRight size={16} />
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!filtered.length && <p>No ranked players match these filters.</p>}
            <p>
              Active players have played in the last 30 days. Trends cover up to
              20 games. Win rate excludes ties. Latest result first. ★ MVP.
              Win streaks count up to the last 10 games. Filters keep all-time ranks.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
