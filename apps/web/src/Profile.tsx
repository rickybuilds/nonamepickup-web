import { useEffect, useState } from "react";
import { ArrowLeftRight, ArrowUpRight } from "lucide-react";
import {
  type PlayerData,
  type Point,
  query,
  useData,
  usePlayers,
  signed,
  date,
  compare,
} from "./players";
import { Gem, Avatar, Failure, useSupporters } from "./PlayerUI";
import { HistoryPanel } from "./HistoryPanel";
import { Events } from "./Events";
import { site } from "./feeds";
import h from "./home.module.css";
import s from "./players.module.css";

const art = import.meta.glob<string>("../../../assets/images/classes/*.webp", {
  eager: true,
  import: "default",
});
function classArt(name: string) {
  const key =
    ({ hwguy: "heavy", heavyweapons: "heavy" } as Record<string, string>)[
      name.toLowerCase()
    ] ?? name.toLowerCase();
  return Object.entries(art).find(([path]) =>
    path.toLowerCase().endsWith("/" + key + "old_tfc.webp"),
  )?.[1];
}
function Trend({ history }: { history: Point[] }) {
  const [size, set] = useState(50);
  const [index, hover] = useState<number>();
  const points = history.filter((p) => Number.isFinite(p.elo)).slice(-size);
  const values = points.map((p) => p.elo);
  const high = Math.max(...values),
    low = Math.min(...values);
  const i = Math.min(index ?? points.length - 1, points.length - 1),
    point = points[i];
  const x = (j: number) => (j * 600) / Math.max(1, points.length - 1);
  const y = (v: number) =>
    high === low ? 85 : 156 - (142 * (v - low)) / (high - low);
  const line = values.map((v, j) => x(j) + "," + y(v)).join(" ");
  return (
    <section>
      <div className={s.between}>
        <h2>Elo history</h2>
        <div className={s.tabs}>
          {[20, 50, 0].map((n) => (
            <button
              key={n}
              aria-pressed={size === n}
              onClick={() => {
                set(n);
                hover(undefined);
              }}
            >
              {n || "All"}
            </button>
          ))}
        </div>
      </div>
      {!point ? (
        <p>No rating history.</p>
      ) : (
        <>
          <p aria-live="polite">
            {date(point.ts)} · <strong>{point.elo} Elo</strong> (
            {signed(point.delta)})
          </p>
          <div
            className={s.plot}
            onPointerLeave={() => hover(undefined)}
            onPointerMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              hover(
                Math.max(
                  0,
                  Math.round(
                    ((e.clientX - rect.left) / rect.width) *
                      (points.length - 1),
                  ),
                ),
              );
            }}
          >
            <svg
              viewBox="0 0 600 170"
              preserveAspectRatio="none"
              role="img"
              aria-label={
                "Elo for last " +
                points.length +
                " matches, range " +
                low +
                " to " +
                high
              }
            >
              <defs>
                <linearGradient id="rating" x2="0" y2="1">
                  <stop stopColor="#ff9e51" stopOpacity=".32" />
                  <stop offset="1" stopColor="#ff9e51" stopOpacity="0" />
                </linearGradient>
              </defs>
              <polygon
                points={"0,170 " + line + " 600,170"}
                fill="url(#rating)"
              />
              <polyline
                points={line}
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              />
              <path
                d={"M" + x(i) + " 0v170"}
                stroke="#f9f9f98a"
                strokeDasharray="3 4"
              />
              <circle cx={x(i)} cy={y(point.elo)} r="5" fill="white" />
            </svg>
          </div>
          <input
            className={s.scrub}
            type="range"
            min="0"
            max={points.length - 1}
            value={i}
            onChange={(e) => hover(Number(e.target.value))}
            aria-label="Explore Elo by game"
            aria-valuetext={date(point.ts) + " " + point.elo + " Elo"}
          />
          <div className={s.between}>
            <small>{date(points[0].ts)}</small>
            <small>{points.length} games</small>
            <small>{date(points.at(-1)!.ts)}</small>
          </div>
        </>
      )}
    </section>
  );
}

function Metrics({ items }: { items: Record<string, string | number> }) {
  return (
    <dl className={s.metrics}>
      {Object.entries(items).map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v.toLocaleString()}</dd>
        </div>
      ))}
    </dl>
  );
}
function Overview({ data }: { data: PlayerData }) {
  const { ratings: r, hampalyzer: c, classes } = data;
  return (
    <>
      <Metrics
        items={{
          Games: r.games,
          "W–L–T": r.record,
          "Win rate": r.wins + r.losses ? r.win_pct + "%" : "—",
          "Best streak": r.best_streak,
          "Games / week": r.pugs_per_week,
          MVPs: c.linked ? c.mvp_games : "—",
        }}
      />
      <div className={s.split}>
        {r.hidden ? (
          <section>
            <h2>Match history</h2>
            <p>This player keeps Elo private.</p>
            <Metrics items={{ Wins: r.wins, Losses: r.losses, Ties: r.ties }} />
          </section>
        ) : (
          <Trend history={r.history} />
        )}
        <section>
          <h2>Class time</h2>
          {!classes.length && <p>No class time recorded.</p>}
          {classes.map((row) => (
            <div key={row.class} className={s.bar}>
              <b>
                {classArt(row.class) && (
                  <img src={classArt(row.class)} alt="" />
                )}
                {row.class}
              </b>
              <meter min={0} max={100} value={row.pct} />
              <small>
                {row.hours}h · {row.pct}%
              </small>
            </div>
          ))}
        </section>
      </div>
      <h2>Combat & objectives</h2>
      {c.linked && c.matches ? (
        <>
          <p>
            {c.matches} matches with imported stats across linked Steam accounts
          </p>
          <Metrics
            items={{
              Kills: c.kills,
              Deaths: c.deaths,
              "K/D": c.kdr,
              "Damage dealt": c.damage,
              "Damage taken": c.damage_taken,
              "Team damage": c.team_damage,
              Captures: c.caps,
              Touches: c.touches,
              "First touches": c.initial_touches,
              "Flag time": Math.round(c.flag_time / 60) + " min",
              "Conc jumps": c.conc_jumps,
              "Loss streak (worst)": r.worst_streak,
            }}
          />
        </>
      ) : (
        <p>{c.linked ? "No imported matches." : "No Steam account linked."}</p>
      )}
    </>
  );
}
const tabs = ["Overview", "Matches", "Maps & activity", "Teammates", "Events"];
export default function Profile() {
  const id = query.get("id") ?? "";
  const path = "player/" + encodeURIComponent(id);
  const { data, refetch, isError } = useData<PlayerData>(path + "/v3", !!id);
  const board = usePlayers();
  const support = useSupporters();
  const rank = board.data?.ranks.get(id);
  const [tab, select] = useState(
    Math.max(0, tabs.indexOf(query.get("view") ?? "")),
  );
  useEffect(() => {
    if (data) document.title = data.player.name + " · NoName Pickups";
  }, [data]);
  if (!data)
    return (
      <main className={h.wrap}>
        <a href="leaderboard.html">← Find a player</a>
        {!id ? (
          <p>Choose a player to view their profile.</p>
        ) : isError ? (
          <Failure retry={refetch} what="this profile" />
        ) : (
          <p>Loading profile…</p>
        )}
      </main>
    );
  const { player: p, ratings: r } = data;
  return (
    <main className={s.page}>
      <div className={s.mast}>
        <div className={h.wrap}>
          <a href="leaderboard.html" className={h.label}>
            ← All players
          </a>
          <div className={s.identity}>
            <Avatar person={p} name={p.name} />
            <div>
              <h1>
                {p.name} {support?.has(id) && <Gem />}
              </h1>
              <small>
                {r.is_active ? "Active" : "Inactive"} · Last match{" "}
                {date(r.last_game_at)}
              </small>
            </div>
            <div className={s.rating}>
              {r.hidden ? (
                <strong>Elo private</strong>
              ) : (
                <>
                  <small>
                    {rank
                      ? "Rank #" + rank
                      : board.data
                        ? "Unranked"
                        : "Current rating"}
                  </small>
                  <strong>{r.elo ?? "—"} Elo</strong>
                  <small>
                    Peak {r.peak_elo} · {signed(r.elo_window.delta)} in{" "}
                    {r.elo_window.games} games
                  </small>
                </>
              )}
            </div>
          </div>
          <div className={s.links}>
            <a className={s.cta} href={compare(id)}>
              <ArrowLeftRight size={16} />
              Compare
            </a>
            {p.steam_id64 && (
              <a
                href={
                  "https://steamcommunity.com/profiles/" +
                  encodeURIComponent(p.steam_id64)
                }
              >
                Steam <ArrowUpRight size={14} />
              </a>
            )}
            <a href={"speedrun-player.html?id=" + encodeURIComponent(id)}>
              Speedruns →
            </a>
            <a href={"defense-iq.html?player=" + encodeURIComponent(id)}>
              Defense IQ →
            </a>
            <a href={"tracker.html?q=" + encodeURIComponent(id)}>
              Identity history →
            </a>
            <a href={site + "/player.html?id=" + encodeURIComponent(id)}>
              Classic profile ↗
            </a>
          </div>
        </div>
      </div>
      <div className={h.wrap}>
        <div className={s.tabs}>
          {tabs.map((t, i) => (
            <button
              key={t}
              aria-pressed={tab === i}
              onClick={() => {
                select(i);
                const url = new URL(location.href);
                if (i) url.searchParams.set("view", t);
                else url.searchParams.delete("view");
                history.replaceState(null, "", url);
              }}
            >
              {t}
            </button>
          ))}
        </div>
        {tab === 0 && <Overview data={data} />}
        {tab === 4 ? (
          <Events path={path} />
        ) : (
          <HistoryPanel key={tab} id={id} hidden={r.hidden} tab={tab} />
        )}
      </div>
    </main>
  );
}
