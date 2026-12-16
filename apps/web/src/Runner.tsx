import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Play, UserRound, Download } from "lucide-react";
import { profile, query, type Identity } from "./players";
import { Failure } from "./PlayerUI";
import { ProfileFrame, Metrics, useProfileTab, classArt } from "./ProfileFrame";
import { site, showClassic } from "./feeds";
import h from "./home.module.css";
import s from "./players.module.css";
import r from "./runner.module.css";

type Run = {
  map: string;
  classId: number;
  className: string;
  steamId: string;
  hasReplay: boolean;
  runId?: number;
  createdAt?: string;
  timeMs?: number;
};
type Best = Run & {
  bestTimeMs: number;
  achievedAt: string;
  recordRank: number | null;
  totalRunners: number | null;
  attempts: number;
  wrGapMs: number | null;
  improvementMs: number | null;
};
type RunnerData = {
  player: { discordId: string | null; playerName: string; steamIds: string[] };
  summary: {
    totalRuns: number;
    mapsCompleted: number;
    enabledMaps: number;
    totalMaps: number;
    currentRecords: number;
    worldRecords: number;
    bestRecordRank: number | null;
    globalRank: number | null;
    globalRunnerCount: number | null;
    lastRunAt: string | null;
  };
  maps: { map: string; category: string; enabled: boolean }[];
  personalBests: Best[];
  worldRecords: Best[];
  recentActivity: Run[];
};
const tabs = [
  "Overview",
  "Personal bests",
  "World records",
  "All runs",
  "Map progress",
];
const mapUrl = (map: string) =>
  "speedrun-map.html?map=" + encodeURIComponent(map);
function time(ms?: number | null) {
  if (ms == null) return "—";
  return (
    Math.floor(ms / 60000) +
    ":" +
    String(Math.floor(ms / 1000) % 60).padStart(2, "0") +
    "." +
    String(ms % 1000).padStart(3, "0")
  );
}
function date(value?: string | null, clock = false) {
  if (!value) return "—";
  return new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: clock ? "short" : undefined,
  });
}
function replay(row: Run) {
  return (
    "speedrun-replay.html?" +
    (row.runId
      ? "runId=" + row.runId
      : new URLSearchParams({
          map: row.map,
          classId: String(row.classId),
          steamid: row.steamId,
        }))
  );
}
function RunList({
  rows,
  bests = false,
  categories,
}: {
  rows: (Run | Best)[];
  bests?: boolean;
  categories: Map<string, string>;
}) {
  const [search, setSearch] = useState(""),
    [role, setRole] = useState(""),
    [category, setCategory] = useState(""),
    [rank, setRank] = useState(""),
    [limit, more] = useState(50);
  const classes = [...new Set(rows.map((row) => row.className))].sort();
  const group = (row: Run) => categories.get(row.map) || "other";
  const groups = [...new Set(rows.map(group))].sort();
  const filtered = rows.filter((row) => {
    if (
      !row.map?.toLowerCase().includes(search.trim().toLowerCase()) ||
      (role && row.className !== role) ||
      (category && group(row) !== category)
    )
      return false;
    if (!rank || !("recordRank" in row)) return true;
    return rank === "other"
      ? row.recordRank !== 1
      : !!row.recordRank && row.recordRank <= Number(rank);
  });
  return (
    <>
      <div className={r.filters}>
        <input
          aria-label="Find map"
          placeholder="Find a map…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          aria-label="Class"
          value={role}
          onChange={(e) => setRole(e.target.value)}
        >
          <option value="">All classes</option>
          {classes.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select
          aria-label="Category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">All categories</option>
          {groups.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        {bests && (
          <select
            aria-label="Rank"
            value={rank}
            onChange={(e) => setRank(e.target.value)}
          >
            <option value="">All ranks</option>
            <option value="1">World records</option>
            <option value="other">Other times</option>
            <option value="3">Top 3</option>
            <option value="10">Top 10</option>
          </select>
        )}
      </div>
      {!filtered.length ? (
        <p>
          {rows.length
            ? "No runs match these filters."
            : "No runs recorded here yet."}
        </p>
      ) : (
        <div className={s.scroll}>
          <table className={s.board + " " + r.times}>
            <thead>
              <tr>
                <th>Map</th>
                <th>Class</th>
                <th>Time</th>
                <th>Replay</th>
                {bests && (
                  <>
                    <th>Rank</th>
                    <th>Attempts</th>
                    <th>WR gap</th>
                    <th>Improvement</th>
                  </>
                )}
                <th>Set</th>
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, limit).map((row, i) => {
                const best = "bestTimeMs" in row ? row : null;
                return (
                  <tr key={i}>
                    <td>
                      <a href={mapUrl(row.map)}>{row.map}</a>
                      <small>{group(row)}</small>
                    </td>
                    <td>{row.className}</td>
                    <td>{time(best?.bestTimeMs ?? row.timeMs)}</td>
                    <td>
                      {row.hasReplay ? (
                        <a
                          href={replay(row)}
                          aria-label={"Watch " + row.map + " " + row.className}
                        >
                          <Play size={13} /> Watch
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                    {bests && best && (
                      <>
                        <td data-label="Rank">
                          {best.recordRank ? "#" + best.recordRank : "—"} /{" "}
                          {best.totalRunners ?? "—"}
                        </td>
                        <td data-label="Attempts">{best.attempts}</td>
                        <td data-label="WR gap">
                          {best.wrGapMs == null
                            ? "—"
                            : best.wrGapMs <= 0
                              ? "WR"
                              : "+" + time(best.wrGapMs)}
                        </td>
                        <td data-label="Improved">
                          {best.improvementMs && best.improvementMs > 0
                            ? "−" + time(best.improvementMs)
                            : "—"}
                        </td>
                      </>
                    )}
                    <td>{date(best?.achievedAt ?? row.createdAt, true)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {filtered.length > limit && (
        <button className={s.cta} onClick={() => more(limit + 50)}>
          Show more · {filtered.length - limit} left
        </button>
      )}
    </>
  );
}
function Progress({
  data,
  details = false,
}: {
  data: RunnerData;
  details?: boolean;
}) {
  const done = new Set(data.personalBests.map((p) => p.map));
  const enabled = data.maps.filter((m) => m.enabled);
  const left = enabled
    .filter((m) => !done.has(m.map))
    .map((m) => m.map)
    .sort();
  const total = enabled.length;
  const count = total - left.length;
  return (
    <>
      <h2>Map progress</h2>
      <div className={s.bar}>
        <b>
          {count} / {total} maps
        </b>
        <meter
          aria-label="Completed enabled maps"
          value={count}
          max={total || 1}
        />
        <strong>
          {total ? ((count / total) * 100).toFixed(1) + "%" : "—"}
        </strong>
      </div>
      <small>
        Enabled maps only · {data.summary.mapsCompleted} completed overall
      </small>
      {details &&
        (left.length ? (
          <>
            <p>
              <a
                className={s.cta}
                download="incomplete-speedrun-maps.txt"
                href={
                  "data:text/plain;charset=utf-8," +
                  encodeURIComponent(left.join("\n"))
                }
              >
                <Download size={16} /> Download unplayed maps ({left.length})
              </a>
            </p>
            <div className={r.maps}>
              {left.map((m) => (
                <a key={m} href={mapUrl(m)}>
                  {m}
                </a>
              ))}
            </div>
          </>
        ) : (
          <p>
            {total ? "Every enabled map completed." : "No map list available."}
          </p>
        ))}
    </>
  );
}
function Overview({ data }: { data: RunnerData }) {
  const { summary: m, personalBests: pbs } = data;
  const classes = new Map<string, number>(),
    days = new Map<string, number>();
  let total = 0,
    fast: Best | undefined,
    long: Best | undefined,
    gain: Best | undefined,
    first: string | undefined,
    last: string | undefined;
  for (const p of pbs) {
    classes.set(p.className, (classes.get(p.className) || 0) + 1);
    total += p.bestTimeMs;
    if (!fast || p.bestTimeMs < fast.bestTimeMs) fast = p;
    if (!long || p.bestTimeMs > long.bestTimeMs) long = p;
    if ((p.improvementMs ?? 0) > (gain?.improvementMs ?? 0)) gain = p;
    if (p.achievedAt) {
      const day = date(p.achievedAt);
      days.set(day, (days.get(day) || 0) + 1);
      if (!first || p.achievedAt < first) first = p.achievedAt;
      if (!last || p.achievedAt > last) last = p.achievedAt;
    }
  }
  const busiest = [...days].sort((a, b) => b[1] - a[1])[0];
  const counts = [...classes].sort((a, b) => b[1] - a[1]);
  return (
    <>
      <Metrics
        items={{
          Runs: m.totalRuns,
          "Maps completed": m.mapsCompleted,
          "Personal bests": m.currentRecords,
          "World records": m.worldRecords,
          "Best rank": m.bestRecordRank ? "#" + m.bestRecordRank : "—",
          Classes: counts.length,
        }}
      />
      <div className={s.split}>
        <section>
          <h2>Career bests</h2>
          {(
            [
              ["Fastest time", fast],
              ["Longest time", long],
              ["Biggest improvement", gain],
            ] as const
          ).map(
            ([label, p]) =>
              p && (
                <div className={s.row + " " + r.career} key={label}>
                  <span>{label}</span>
                  <a href={mapUrl(p.map)}>
                    {p.map} <small>{p.className}</small>
                  </a>
                  <strong>
                    {time(
                      label === "Biggest improvement"
                        ? p.improvementMs
                        : p.bestTimeMs,
                    )}
                  </strong>
                </div>
              ),
          )}
          {busiest && (
            <div className={s.row + " " + r.career}>
              <span>Most PBs in a day</span>
              <span>{busiest[0]}</span>
              <strong>{busiest[1]}</strong>
            </div>
          )}
          {!pbs.length && <p>No personal bests yet.</p>}
          <Progress data={data} />
        </section>
        <section>
          <h2>Personal bests by class</h2>
          {counts.map(([name, n]) => (
            <div key={name} className={s.bar}>
              <b>
                {classArt(name) && <img src={classArt(name)} alt="" />}
                {name}
              </b>
              <meter aria-label={name} max={counts[0][1]} value={n} />
              <strong>{n}</strong>
            </div>
          ))}
          {pbs.length > 0 && (
            <>
              <h2>Statistics</h2>
              <div className={r.stats}>
                {Object.entries({
                  "Total PB time": time(total),
                  "Average PB": time(Math.round(total / pbs.length)),
                  "First PB": date(first),
                  "Latest PB": date(last),
                }).map(([k, v]) => (
                  <div key={k}>
                    <small>{k}</small>
                    <strong>{v}</strong>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      </div>
    </>
  );
}
export default function Runner() {
  const id = query.get("id")?.trim() || "";
  const controls = useProfileTab(tabs);
  const { tab } = controls;
  const { data, isError, refetch } = useQuery<RunnerData>({
    queryKey: ["runner", id],
    enabled: !!id,
    staleTime: 120000,
    queryFn: async ({ signal }) => {
      const res = await fetch(
        "/api/speedruns/players/" + encodeURIComponent(id),
        { signal, credentials: "omit" },
      );
      if (!res.ok) throw Error("Runner unavailable");
      const result = await res.json();
      if (!result?.player || !result.summary) throw Error("Missing runner");
      return result;
    },
  });
  const discord = data?.player.discordId || (/^\d+$/.test(id) ? id : "");
  const steam = useQuery<Identity | null>({
    queryKey: ["steam", discord],
    enabled: !!discord,
    staleTime: 300000,
    retry: false,
    queryFn: async ({ signal }) => {
      const res = await fetch(
        "/api/steam/profile/" + encodeURIComponent(discord),
        { signal, credentials: "omit" },
      );
      return res.ok ? (await res.json()).data : null;
    },
  });
  const name = steam.data?.personaname || data?.player.playerName || id;
  useEffect(() => {
    if (data) document.title = name + " · Speedruns · NoName Pickups";
  }, [data, name]);
  if (!data)
    return (
      <main className={h.wrap}>
        <a href="speedruns.html">← Speedruns</a>
        {!id ? (
          <p>Choose a runner.</p>
        ) : isError ? (
          <Failure what="this runner" retry={refetch} />
        ) : (
          <p>Loading runner…</p>
        )}
      </main>
    );
  const m = data.summary;
  const categories = new Map(data.maps.map((row) => [row.map, row.category]));
  return (
    <ProfileFrame
      {...controls}
      person={{ ...steam.data, id: discord || id }}
      name={name}
      back={["speedruns.html", "Speedruns"]}
      subtitle={
        <span title={data.player.steamIds.join(", ")}>
          Runner · Last run {date(m.lastRunAt)}
        </span>
      }
      rating={
        <>
          <small>Global rank</small>
          <strong>{m.globalRank ? "#" + m.globalRank : "Unranked"}</strong>
          <small>
            {m.globalRunnerCount
              ? "of " + m.globalRunnerCount.toLocaleString() + " runners"
              : "Speedruns"}
          </small>
        </>
      }
      primary={
        discord ? (
          <a className={s.cta} href={profile(discord)}>
            <UserRound size={16} /> Pickup profile
          </a>
        ) : null
      }
      links={
        <>
          <a href="speedrun-maps.html">Speedrun maps →</a>
          {showClassic && (
            <a
              href={site + "/speedrun-player.html?id=" + encodeURIComponent(id)}
            >
              Classic profile ↗
            </a>
          )}
        </>
      }
    >
      {tab === 0 ? (
        <Overview data={data} />
      ) : tab === 4 ? (
        <Progress data={data} details />
      ) : (
        <RunList
          key={tab}
          rows={
            tab === 1
              ? data.personalBests
              : tab === 2
                ? data.worldRecords
                : data.recentActivity
          }
          categories={categories}
          bests={tab === 1}
        />
      )}
    </ProfileFrame>
  );
}
