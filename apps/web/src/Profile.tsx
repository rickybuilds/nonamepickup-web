import { eloBand, rankMedal } from "./playerRanks";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeftRight, LockKeyhole } from "lucide-react";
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
import { TrophyCabinet } from "./TrophyCabinet";
import { WrappedLaunch } from "./WrappedLaunch";
import { classArt, ProfileFrame, Metrics, useProfileTab } from "./ProfileFrame";
import { Failure } from "./PlayerUI";
import { MapImage } from "./Results";
import { HistoryPanel, LastTen } from "./HistoryPanel";
import { Events } from "./Events";
import { PlayerAnalytics } from "./PlayerAnalytics";
import { site, showClassic } from "./feeds";
import h from "./home.module.css";
import s from "./players.module.css";

function WanderingMedic() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const medic = ref.current;
    if (!medic) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const between = (low: number, high: number) => low + Math.random() * (high - low);
    const point = () => ({
      x: between(16, Math.max(16, window.innerWidth - medic.offsetWidth - 16)),
      y: between(16, Math.max(16, window.innerHeight - (medic.offsetHeight || 204) - 16)),
    });
    let current = { x: 0, y: 0 };
    let walk: Animation | undefined;
    let timer: number | undefined;

    function syncVisibility() {
      if (document.hidden) walk?.pause();
      else walk?.play();
    }

    const wander = () => {
      const distance = (p: typeof current) => Math.hypot(p.x - current.x, p.y - current.y);
      const minimum = Math.hypot(window.innerWidth, window.innerHeight) * 0.24;
      let next = point();
      for (let i = 0; i < 8 && distance(next) < minimum; i++) next = point();
      medic.style.setProperty("--facing", next.x >= current.x ? "1" : "-1");
      const transform = `translate3d(${next.x}px, ${next.y}px, 0)`;
      walk = medic.animate([{ transform: medic.style.transform }, { transform }], {
        fill: "forwards",
        duration: Math.min(16000, Math.max(3200, distance(next) / between(55, 95) * 1000)),
      });
      walk.onfinish = () => {
        medic.style.transform = transform;
        walk?.cancel();
        current = next;
        walk = undefined;
        timer = window.setTimeout(wander, between(550, 2400));
      };
      syncVisibility();
    };
    const stop = () => {
      window.clearTimeout(timer);
      if (walk) {
        walk.onfinish = null;
        walk.cancel();
        walk = undefined;
      }
    };
    const restart = () => {
      stop();
      if (reduced.matches) return;
      current = point();
      medic.style.transform = `translate3d(${current.x}px, ${current.y}px, 0)`;
      wander();
    };
    const resize = () => {
      stop();
      timer = window.setTimeout(restart, 160);
    };
    document.addEventListener("visibilitychange", syncVisibility);
    window.addEventListener("resize", resize);
    reduced.addEventListener("change", restart);
    restart();
    return () => {
      stop();
      document.removeEventListener("visibilitychange", syncVisibility);
      window.removeEventListener("resize", resize);
      reduced.removeEventListener("change", restart);
    };
  }, []);

  return createPortal(
    <div ref={ref} className={s.wheaties} aria-hidden="true">
      <div>
        <svg viewBox="0 0 30 128">
          {[6, 3].map(width => (
            <path key={width} strokeWidth={width} stroke={width === 6 ? "#2b180f" : "#8b552f"}
              d="M23 10 C23 3 13 1 9 7 C6 12 9 17 15 18 L12 123" />
          ))}
        </svg>
        <img src={classArt("medic")} alt="" />
      </div>
    </div>,
    document.body,
  );
}

function Trend({ history }: { history: Point[] }) {
  const [size, set] = useState(50);
  const [index, hover] = useState<number>();
  const points = history.filter((p) => Number.isFinite(p.elo)).slice(-size);
  const values = points.map((p) => p.elo);
  const step = Math.max(1, Math.ceil((Math.max(...values) - Math.min(...values)) / 5));
  const low = Math.min(...values);
  const high = low + 5 * step;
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
            {Array.from({ length: 6 }, (_, tick) => {
              const value = high - tick * step;
              return <span key={tick} className={s.tick} style={{ top: y(value) / 1.7 + "%" }}>
                <small>{value}</small>
              </span>;
            })}
            <div className={s.eloTip} style={{
              left: `clamp(0px, calc(${x(i) / 6}% - 68px), 100% - 136px)`,
              top: y(point.elo) < 85 ? "62%" : "6%",
            }}>
              <small>{date(point.ts)}</small>
              <strong>{point.elo} Elo</strong>{" "}
              <b className={s.trendDelta} data-down={point.delta < 0}>{signed(point.delta)}</b>
            </div>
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
                points={"0,170 " + line + " " + x(points.length - 1) + ",170"}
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
            aria-valuetext={date(point.ts) + " " + point.elo + " Elo " + signed(point.delta)}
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

function MapRecord({ ratings, map, select }: {
  ratings: PlayerData["ratings"];
  map: string;
  select: (map: string) => void;
}) {
  const record = ratings.mapRecords?.find(row => row.map === map) ?? ratings;
  const { games, wins, losses, ties } = record;
  const unknown = games - wins - losses - ties;
  return (
    <div className={s.mapRecord}>
      <label>
        Record by map
        <select className={s.field} value={map} onChange={event => select(event.target.value)}>
          <option value="">All maps</option>
          {ratings.mapRecords?.map(row => (
            <option key={row.map} value={row.map}>{row.map}</option>
          ))}
        </select>
      </label>
      <output aria-live="polite">
        <strong>{wins}W &middot; {losses}L &middot; {ties}T</strong>
        <span>{games.toLocaleString()} {games === 1 ? "game" : "games"}</span>
        <span>{wins + losses ? (wins * 100 / (wins + losses)).toFixed(1) + "%" : "–"} win rate</span>
        {unknown > 0 && <span>{unknown} unconfirmed</span>}
      </output>
    </div>
  );
}

function Overview({ data, map, select }: { data: PlayerData; map: string; select: (map: string) => void }) {
  const { ratings: r, hampalyzer: c, classes } = data;
  const records = r.mapRecords ?? [];
  const maps = [...records].sort((a, b) => b.games - a.games).slice(0, 5);
  const selected = records.find(row => row.map === map);
  if (selected && !maps.includes(selected)) maps[4] = selected;
  const unknown = r.games - r.wins - r.losses - r.ties;
  return (
    <>
      <h2>Career totals</h2>
      <Metrics
        items={{
          Games: r.games,
          "W–L–T": r.record,
          "Win rate": r.wins + r.losses ? (100 * r.wins / (r.wins + r.losses)).toFixed(1) + "%" : "—",
          "Best streak": r.best_streak,
          "Games / week": r.pugs_per_week,
          MVPs: c.linked ? c.mvp_games : "—",
        }}
      />
      {unknown > 0 && (
        <p>
          {unknown} {unknown === 1 ? "game has" : "games have"} no confirmed result
          for this player. W–L–T and win rate exclude {unknown === 1 ? "it" : "them"}.
        </p>
      )}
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
        <section className={s.classTime}>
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
              <small>{row.hours}h</small>
              <small>{row.pct}%</small>
            </div>
          ))}
        </section>
      </div>
      {!!maps.length && <section className={s.mapOverview}>
        <MapRecord ratings={r} map={map} select={select} />
        <div className={s.mapStrip}>
          {maps.map(row => (
            <button key={row.map} aria-pressed={map === row.map}
              onClick={() => select(map === row.map ? "" : row.map)}>
              <MapImage name={row.map} preview={false} />
              <b>{row.map}</b>
              <small>
                {row.games} {row.games === 1 ? "game" : "games"} · {row.wins}W {row.losses}L {row.ties}T
                {row.wins + row.losses > 0 && " · " + (100 * row.wins / (row.wins + row.losses)).toFixed(1) + "%"}
              </small>
            </button>
          ))}
        </div>
      </section>}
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
const tabs = ["Overview", "Matches", "Maps & activity", "Teammates", "Events", "Analytics"];
export default function Profile() {
  const id = query.get("id") ?? "";
  const path = "player/" + encodeURIComponent(id);
  const { data, refetch, isError } = useData<PlayerData>(path + "/v3", !!id);
  const legacy =
    !!data && !data.ratings.hidden && data.ratings.standings_rank === undefined;
  const board = usePlayers(legacy);
  const rank = legacy
    ? board.data?.ranks.get(id)
    : data?.ratings.standings_rank;
  const medal = rankMedal(rank);
  const [map, setMap] = useState("");
  const controls = useProfileTab(tabs);
  const { tab } = controls;
  useEffect(() => {
    if (data) document.title = data.player.name + " · NoName Pickups";
  }, [data]);
  if (!data)
    return (
      <main className={h.wrap}>
        <a href="leaderboard.html">← Find a player</a>
        {!id ? null : isError ? (
          <Failure retry={refetch} what="this profile" />
        ) : (
          <p>Loading profile…</p>
        )}
      </main>
    );
  const { player: p, ratings: r } = data;
  return (
    <ProfileFrame
      {...controls}
      person={p}
      name={p.name}
      back={["leaderboard.html", "All players"]}
      subtitle={
        <>
          <span className={s.activityDot} data-active={r.is_active} />
          {r.is_active ? "Active" : "Inactive"} · Last match{" "}
          {date(r.last_game_at)}
        </>
      }
      form={<LastTen id={id} name={p.name} hidden={r.hidden} />}
      rating={
        r.hidden ? (
          <span className={s.privateRating}>
            <LockKeyhole size={16} aria-hidden="true" /> Elo private
          </span>
        ) : (
          <div className={s.eloPanel}>
            {medal ? (
              <img src={medal} alt={"Leaderboard #" + rank} title={"Leaderboard #" + rank} />
            ) : rank ? (
              <b className={s.rankNumber}>
                <span>Leaderboard</span> #{rank}
              </b>
            ) : (
              <b>{!legacy || board.data ? "Unranked" : "Current rating"}</b>
            )}
            <div>
              {r.elo != null && (
                <b className={s.band} title="Elo band · use !elo to check your rank">
                  Rank {eloBand(r.elo)}
                </b>
              )}
              <strong>{r.elo ?? "—"} <span>Elo</span></strong>
              <small>
                {r.elo != null && r.peak_elo === r.elo ? "Career high" : "Peak " + (r.peak_elo ?? "—")}
                {r.elo_window.delta != null && (
                  <>
                    {" · "}
                    <b data-direction={Math.sign(r.elo_window.delta)}>
                      {signed(r.elo_window.delta)}
                    </b>{" "}
                    in {r.elo_window.games} {r.elo_window.games === 1 ? "game" : "games"}
                  </>
                )}
              </small>
            </div>
          </div>
        )
      }
      primary={
        <a className={s.cta} href={compare(id)}>
          <ArrowLeftRight size={16} />
          Compare
        </a>
      }
      links={
        <>
          <WrappedLaunch id={id} />
          <a href={"speedrun-player.html?id=" + encodeURIComponent(id)}>
            Speedruns →
          </a>
          <a href={"defense-iq.html?player=" + encodeURIComponent(id)}>
            Defense IQ →
          </a>
          <a href={"tracker.html?q=" + encodeURIComponent(id)}>
            Identity history →
          </a>
          {showClassic && (
            <a href={site + "/player.html?id=" + encodeURIComponent(id)}>
              Classic profile ↗
            </a>
          )}
        </>
      }
    >
      {id === "700890663385956393" && <WanderingMedic />}
      {tab === 0 && <TrophyCabinet id={id} />}
      {(tab === 1 || tab === 2) && !!r.mapRecords?.length && <MapRecord ratings={r} map={map} select={setMap} />}
      {tab === 0 && <Overview data={data} map={map} select={setMap} />}
      {tab === 5 ? (
        <PlayerAnalytics key={id} id={id} />
      ) : tab === 4 ? (
        <Events path={path} />
      ) : (
        <HistoryPanel key={tab + map} selectedMap={tab === 1 || tab === 2 ? map : ""} id={id} hidden={r.hidden} tab={tab} />
      )}
    </ProfileFrame>
  );
}
