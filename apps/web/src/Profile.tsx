import { useEffect, useState } from "react";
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
import { HistoryPanel, LastTen } from "./HistoryPanel";
import { Events } from "./Events";
import { site, showClassic } from "./feeds";
import h from "./home.module.css";
import s from "./players.module.css";

const medals = import.meta.glob<string>(
  "../../../assets/images/icons/webp/nn-rank-*.webp",
  { eager: true, import: "default" },
);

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
        <span>{wins + losses ? Math.round(wins * 100 / (wins + losses)) + "%" : "–"} win rate</span>
        {unknown > 0 && <span>{unknown} unconfirmed</span>}
      </output>
    </div>
  );
}

function Overview({ data }: { data: PlayerData }) {
  const { ratings: r, hampalyzer: c, classes } = data;
  const unknown = r.games - r.wins - r.losses - r.ties;
  return (
    <>
      <h2>Career totals</h2>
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
  const legacy =
    !!data && !data.ratings.hidden && data.ratings.standings_rank === undefined;
  const board = usePlayers(legacy);
  const rank = legacy
    ? board.data?.ranks.get(id)
    : data?.ratings.standings_rank;
  const medal = medals[`../../../assets/images/icons/webp/nn-rank-${rank}.webp`];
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
          {r.is_active ? "Active" : "Inactive"} · Last match{" "}
          {date(r.last_game_at)}
          {r.is_active && <LastTen id={id} />}
        </>
      }
      rating={
        r.hidden ? (
          <span className={s.privateRating}>
            <LockKeyhole size={16} aria-hidden="true" /> Elo private
          </span>
        ) : (
          <div className={s.eloPanel}>
            {medal ? (
              <img src={medal} alt={"Rank " + rank} />
            ) : rank ? (
              <b className={s.rankNumber}>
                <span>Rank</span> #{rank}
              </b>
            ) : (
              <b>{!legacy || board.data ? "Unranked" : "Current rating"}</b>
            )}
            <div>
              <strong>{r.elo ?? "—"} <span>Elo</span></strong>
              <small>
                Peak {r.peak_elo ?? "—"}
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
      {tab === 0 && <TrophyCabinet id={id} />}
      {tab <= 2 && !!r.mapRecords?.length && <MapRecord ratings={r} map={map} select={setMap} />}
      {tab === 0 && <Overview data={data} />}
      {tab === 4 ? (
        <Events path={path} />
      ) : (
        <HistoryPanel key={tab + map} selectedMap={tab === 1 || tab === 2 ? map : ""} id={id} hidden={r.hidden} tab={tab} />
      )}
    </ProfileFrame>
  );
}
