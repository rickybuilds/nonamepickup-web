import { names } from "./weaponNames";
import { useEffect, useState } from "react";
import { Gem, Failure, useSupporters } from "./PlayerUI";
import { profile } from "./players";
import { Bars, Shell, Totals, fmt, label, useReport, views } from "./ReportUI";
import RoundComparison from "./RoundComparison";
import Ratings from "./Ratings";
import s from "./analysis.module.css";

type Row = {
  id?: string;
  player?: string;
  map?: string;
  weapon?: string;
  matches?: number;
  value: number;
  secondary?: number;
  match_id?: string;
  round_num?: number;
};
type Group = Record<string, Row[]>;
type Detail = Row & {
  last_30_days: number;
  last_90_days: number;
  total_kills: number;
  average_team_score: number;
};
type Report = Record<
  | "per_game"
  | "combat"
  | "flags"
  | "roles"
  | "rounds"
  | "matches"
  | "chaos"
  | "mvp_results"
  | "streaks",
  Group
> & {
  summary: Record<string, number>;
  qualification: Record<string, number>;
  generated_at: number;
  activity: { month: string; matches: number }[];
  top_month?: { month: string; matches: number } | null;
  mvps: Row[];
  mvp_rate: Row[];
  maps: { details: Detail[]; leaders: Row[] };
  weapons: { totals: Detail[]; leaders: Row[]; maps: Row[] };
};

const mapLink = (name: string) => "map.html?map=" + encodeURIComponent(name);
function Leaders({
  rows,
  title,
  metric = "",
}: {
  rows: Row[];
  title: string;
  metric?: string;
}) {
  const supporters = useSupporters();
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.value)));
  return (
    <section className={s.board}>
      <h3>{title}</h3>
      {!rows.length && <p>No records yet.</p>}
      {rows.map((r, i) => {
        const outcome = ["wins", "losses", "ties"].includes(metric);
        const award = outcome || metric === "Awards";
        const value = metric.endsWith("flag_time")
          ? fmt(Math.floor(r.value / 60)) + "m " + (r.value % 60) + "s"
          : fmt(r.value) +
            (["mvp_rate", "mvp_efficiency", "conversion", "win_rate"].includes(
              metric,
            )
              ? "%"
              : "");
        return (
          <div className={s.rank} key={i}>
            <span>{i + 1}</span>
            <div>
              {r.id ? (
                <a href={profile(r.id)}>
                  {r.player} {supporters?.has(String(r.id)) && <Gem />}
                </a>
              ) : (
                r.player || <a href={mapLink(r.map!)}>{r.map}</a>
              )}
              {r.match_id ? (
                <small>
                  <a href={"match.html?id=" + encodeURIComponent(r.match_id)}>
                    {r.map} · #{r.match_id}{" "}
                    {r.round_num ? "· R" + r.round_num : ""} ↗
                  </a>
                </small>
              ) : (
                r.matches != null &&
                metric !== "games" && (
                  <small>
                    {award && r.matches > 0
                      ? fmt((100 * r.value) / r.matches) + "% of "
                      : ""}
                    {fmt(r.matches)} {outcome ? metric : "games"}
                    {["mvp_rate", "mvp_efficiency"].includes(metric) &&
                    r.secondary != null
                      ? " · " + fmt(r.secondary) + " MVPs"
                      : ""}
                  </small>
                )
              )}
            </div>
            <strong>{value}</strong>
            <i style={{ width: (Math.abs(r.value) / max) * 100 + "%" }} />
          </div>
        );
      })}
    </section>
  );
}
function Overview({ a }: { a: Report }) {
  const [metric, set] = useState("Awards");
  const options: Group = {
    Awards: a.mvps,
    "MVP rate": a.mvp_rate,
    ...a.mvp_results,
  };
  const t = a.summary;
  const record = a.top_month;
  const monthLabel = (month: string, year?: "numeric") =>
    new Date(month + "-01T00:00:00Z").toLocaleDateString("en-US", {
      month: "short",
      year,
      timeZone: "UTC",
    });
  return (
    <>
      <Totals
        items={{
          Matches: fmt(t.matches),
          "Stat players": fmt(t.players),
          Rounds: fmt(t.rounds),
          Kills: fmt(t.total_kills),
        }}
      />
      <div className={s.split}>
        <section>
          <h2>Completed matches</h2>
          <Bars
            benchmark={record ? ["Top Month", record.matches] : undefined}
            items={a.activity.map((r) => [monthLabel(r.month), r.matches])}
          />
          <p>
            {record && (
              <strong className={s.record}>
                Top Month · {monthLabel(record.month, "numeric")} · {fmt(record.matches)} matches
              </strong>
            )}
            {a.activity[0]?.month} – {a.activity.at(-1)?.month} · Current month
            in progress
          </p>
        </section>
        <section>
          <div className={s.row}>
            <h2>MVP leaders</h2>
            <select
              aria-label="MVP metric"
              value={metric}
              onChange={(e) => set(e.target.value)}
            >
              {Object.keys(options).map((k) => (
                <option key={k} value={k}>
                  {label(k)}
                </option>
              ))}
            </select>
          </div>
          <Leaders
            title={
              metric === "MVP rate"
                ? "MVP games / rated games · 25+ games"
                : metric === "Awards"
                  ? "Match awards"
                  : "MVPs in " + metric
            }
            rows={options[metric]}
            metric={metric === "MVP rate" ? "mvp_rate" : metric}
          />
        </section>
      </div>
      <h2>Career vs. per game</h2>
      <div className={s.grid}>
        {["kills", "damage"].map((k) => (
          <section key={k}>
            <Leaders
              title={"Career " + k}
              rows={a.combat[k === "damage" ? "enemy_damage" : k]}
            />
            <Leaders
              title={
                k + " / game · " + a.qualification.minimum_games + "+ games"
              }
              rows={a.per_game[k]}
            />
          </section>
        ))}
      </div>
    </>
  );
}
function Records({ a, per }: { a: Report; per: boolean }) {
  const groups: Record<string, Group> = per
    ? { "Per game": a.per_game }
    : {
        Career: a.combat,
        Flags: a.flags,
        Classes: a.roles,
        Round: a.rounds,
        Match: a.matches,
        Streaks: a.streaks,
        Chaos: a.chaos,
      };
  const [group, set] = useState(Object.keys(groups)[0]);
  return (
    <>
      <div className={s.row}>
        <h2>{per ? "Efficiency leaders" : "Player records"}</h2>
        {!per && (
          <select
            value={group}
            aria-label="Record category"
            onChange={(e) => set(e.target.value)}
          >
            {Object.keys(groups).map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        )}
      </div>
      <p>
        {group === "Streaks"
          ? "Ties preserve a streak."
          : group === "Flags"
            ? "Conversion measures captures per initial touch, with at least 10 touches."
            : group === "Classes"
              ? "Offense and defense measure enemy damage by role."
              : per || group === "Career" || group === "Chaos"
                ? "Qualified rates require " +
                  a.qualification.minimum_games +
                  " games."
                : "Individual highs in a single " + group.toLowerCase() + "."}
      </p>
      <div className={s.grid}>
        {Object.entries(groups[group]).map(([k, rows]) => (
          <Leaders
            key={k}
            title={
              label(k) +
              (per && ["kills", "deaths", "damage", "captures"].includes(k)
                ? " / game"
                : "")
            }
            metric={k}
            rows={rows}
          />
        ))}
      </div>
    </>
  );
}
function Explorer({ a, maps }: { a: Report; maps: boolean }) {
  const key = maps ? "map" : "weapon";
  const rows = maps ? a.maps.details : a.weapons.totals;
  const [standing, rankBy] = useState<
    "matches" | "total_kills" | "average_team_score"
  >("matches");
  const [choice, set] = useState("");
  const entry = rows.find((r) => r[key] === choice) || rows[0];
  if (!entry) return <p>No records available.</p>;
  const id = entry[key]!;
  const leaders = (maps ? a.maps : a.weapons).leaders.filter(
    (r) => r[key] === id,
  );
  return (
    <>
      <div className={s.row}>
        <h2>{maps ? "Map records" : "Weapon records"}</h2>
        <select
          aria-label={key}
          value={id}
          onChange={(e) => set(e.target.value)}
        >
          {rows.map((r) => (
            <option key={r[key]} value={r[key]}>
              {maps ? r.map : names[r.weapon!] || r.weapon}
            </option>
          ))}
        </select>
      </div>
      <Totals
        items={{
          Games: fmt(entry.matches),
          [maps ? "Kills" : "Total"]: fmt(
            maps ? entry.total_kills : entry.value,
          ),
          [maps ? "Games · 30 days" : "Last 30 days"]: fmt(entry.last_30_days),
          [maps ? "Games · 90 days" : "Last 90 days"]: fmt(entry.last_90_days),
        }}
      />
      {maps && (
        <p>
          Maps with {a.qualification.minimum_map_archive_games}+ games · Average
          team score {fmt(entry.average_team_score)} ·{" "}
          <a href={mapLink(id)}>Open {id} →</a>
        </p>
      )}
      <div className={s.grid}>
        <Leaders
          title={id === "suicide" ? "Suicides" : "Player kills"}
          rows={leaders}
        />
        {maps ? (
          <section>
            <select
              aria-label="Rank maps by"
              value={standing}
              onChange={(e) => rankBy(e.target.value as typeof standing)}
            >
              <option value="matches">Most played</option>
              <option value="total_kills">Total kills</option>
              <option value="average_team_score">Average team score</option>
            </select>
            <Leaders
              title={label(standing)}
              metric={standing === "matches" ? "games" : standing}
              rows={a.maps.details
                .filter(
                  (r) =>
                    r[standing] != null &&
                    (standing !== "average_team_score" ||
                      r.matches! >= a.qualification.minimum_map_games),
                )
                .map((r) => ({ ...r, value: r[standing]! }))
                .sort((a, b) => b.value - a.value)}
            />
          </section>
        ) : (
          <Leaders
            title="By map"
            rows={a.weapons.maps.filter((r) => r.weapon === id)}
          />
        )}
      </div>
    </>
  );
}
function Data({ view }: { view: string }) {
  const { data, dataUpdatedAt, isError, isFetching, refetch, failureCount } = useReport<Report>(
    "/api/analytics?limit=5",
    "Analytics",
  );
  if (!data)
    return isError ? (
      <Failure what="analytics" retry={refetch} />
    ) : (
      <p role="status">
        {failureCount
          ? "Report temporarily unavailable. Retrying…"
          : "Loading the latest report…"}
      </p>
    );
  const a = data.report;
  return (
    <>
      <p>
        <small>
          Report generated {new Date(a.generated_at * 1000).toLocaleString()}
          {" · "}Checked {new Date(dataUpdatedAt).toLocaleTimeString()}
        </small>
      </p>
      {(data.stale || isError) && (
        <p role="status">
          {data.updating && !isError ? (
            "Updating report…"
          ) : isFetching ? (
            "Checking for updates…"
          ) : (
            <>
              Couldn’t update the report.{" "}
              <button onClick={() => refetch()}>Retry</button>
            </>
          )}
        </p>
      )}
      {view === "overview" ? (
        <Overview a={a} />
      ) : view === "maps" || view === "weapons" ? (
        <Explorer key={view} a={a} maps={view === "maps"} />
      ) : (
        <Records key={view} a={a} per={view === "per-game"} />
      )}
    </>
  );
}
function current() {
  const key = location.hash.slice(1);
  return Object.hasOwn(views, key) ? key : "overview";
}
export default function Analytics() {
  const [view, set] = useState(current);
  useEffect(() => {
    const change = () => {
      if (location.hash !== "#directory") set(current());
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  return (
    <Shell view={view}>
      {view === "rounds" ? (
        <RoundComparison />
      ) : view.endsWith("-ratings") ? (
        <Ratings key={view} defense={view === "defense-ratings"} />
      ) : (
        <Data view={view} />
      )}
    </Shell>
  );
}
