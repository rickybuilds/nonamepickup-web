import { WeaponViewer, weaponIds, thumbnail } from "./WeaponViewer";
import { MapImage } from "./Results";
import { names } from "./weaponNames";
import { useEffect, useState } from "react";
import { Activity, Crosshair, Flag, Gamepad2, Layers, Scale, Skull, Timer, Trophy, Users, Zap } from "lucide-react";
import { Avatar, Gem, Failure, useSupporters } from "./PlayerUI";
import { profile, usePlayers, type Identity } from "./players";
import { Shell, fmt, label, useReport, views } from "./ReportUI";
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
  rounds_by_class?: Record<string, Group>;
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
  roster,
}: {
  rows: Row[];
  title: string;
  metric?: string;
  roster?: Map<string, Identity>;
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
        const value = recordValue(r, metric);
        return (
          <div className={s.rank} key={i}>
            <span>{i + 1}</span>
            <div>
              {r.id ? (
                <a href={profile(r.id)} className={roster ? s.leaderName : undefined}>
                  {roster && <Avatar person={roster.get(String(r.id))} name={r.player || "?"} />}
                  <span>{r.player}</span> {supporters?.has(String(r.id)) && <Gem />}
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
            {roster && metric ? (
              <span className={s.awardTrack}><span style={{ width: (Math.abs(r.value) / max) * 100 + "%" }} /></span>
            ) : null}
            <strong>
              {value}
              {roster && !metric && (
                <span className={s.statTrack} aria-hidden="true">
                  <span style={{ width: (Math.abs(r.value) / max) * 100 + "%" }} />
                </span>
              )}
            </strong>
            {!roster && <i style={{ width: (Math.abs(r.value) / max) * 100 + "%" }} />}
          </div>
        );
      })}
    </section>
  );
}
function Overview({ a }: { a: Report }) {
  const players = usePlayers();
  const roster = new Map<string, Identity>(players.data?.all.map(p => [p.id, p]));
  const [metric, set] = useState("Awards");
  const options: Group = {
    Awards: a.mvps,
    "MVP rate": a.mvp_rate,
    ...a.mvp_results,
  };
  const t = a.summary;
  const record = a.top_month;
  const peak = Math.max(1, record?.matches ?? 0, ...a.activity.map(r => r.matches));
  const step = Math.ceil(peak / 25) * 5;
  const ceiling = step * 5;
  const monthLabel = (month: string, year?: "numeric") =>
    new Date(month + "-01T00:00:00Z").toLocaleDateString("en-US", {
      month: "short",
      year,
      timeZone: "UTC",
    });
  return (
    <div className={s.overview}>
      <div className={s.summaryStrip}>
        {([
          [Gamepad2, "Matches", t.matches],
          [Users, "Stat players", t.players],
          [Layers, "Rounds", t.rounds],
          [Crosshair, "Kills", t.total_kills],
        ] as const).map(([Icon, title, value]) => (
          <div key={title}><Icon aria-hidden="true" /><div>{title}<strong>{fmt(value)}</strong></div></div>
        ))}
      </div>
      <div className={s.overviewPair}>
        <section>
          <header><h2>Completed <em>matches</em></h2><small>Last 12 months</small></header>
          {record && <div className={s.recordLabel}>
            <Trophy size={17} aria-hidden="true" />
            All-time high · {monthLabel(record.month, "numeric")} · {fmt(record.matches)} matches
          </div>}
          {a.activity.length ? <>
            <div className={s.monthScroll}>
              <div className={s.monthPlot}>
                {Array.from({length: 6}, (_, i) => (
                  <div key={i} className={s.gridLine} style={{bottom: i * 20 + "%"}}>
                    <span>{fmt(step * i)}</span>
                  </div>
                ))}
                {record && <div className={s.highLine} style={{bottom: record.matches / ceiling * 100 + "%"}} />}
                {a.activity.map(({month, matches}, i) => {
                  const previous = a.activity[i - 1]?.matches;
                  const change = previous ? (matches - previous) * 100 / previous : null;
                  const detail = monthLabel(month, "numeric") + " · " + fmt(matches) + " matches" +
                    (change == null ? "" : " · " + (change > 0 ? "+" : "") + change.toFixed(1) + "% vs previous month") +
                    (i === a.activity.length - 1 ? " (in progress)" : "");
                  return <div key={month} className={s.month} tabIndex={0} role="img" aria-label={detail}>
                    <span className={s.monthDetail}>{detail}</span>
                    <b>{fmt(matches)}</b>
                    <i style={{height: matches / ceiling * 100 + "%"}} />
                    <span className={s.monthLabel}>{monthLabel(month)}</span>
                  </div>;
                })}
              </div>
            </div>
            <small>{monthLabel(a.activity[0].month, "numeric")} – {monthLabel(a.activity.at(-1)!.month, "numeric")} · Current month in progress</small>
          </> : <p>No activity recorded.</p>}
        </section>
        <section className={s.mvpBoard}>
          <header>
            <h2>MVP <em>leaders</em></h2>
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
          </header>
          <Leaders
            roster={roster}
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
      <section className={s.careerPanel}>
      <header><h2>Career vs. <em>per game</em></h2><small>{a.qualification.minimum_games}+ games for per-game rankings</small></header>
      <div className={s.careerGrid}>
        {["kills", "damage"].map((k) => (
          <div key={k}>
            <Leaders
              roster={roster}
              title={"Career " + k}
              rows={a.combat[k === "damage" ? "enemy_damage" : k]}
            />
            <Leaders
              roster={roster}
              title={label(k) + " / game"}
              rows={a.per_game[k]}
            />
          </div>
        ))}
      </div>
      </section>
    </div>
  );
}
function recordValue(r: Row, metric: string) {
  if (metric.endsWith("flag_time"))
    return fmt(Math.floor(r.value / 60)) + "m " + (r.value % 60) + "s";
  const percent = ["mvp_rate", "mvp_efficiency", "conversion", "win_rate"].includes(metric);
  return fmt(r.value) + (percent ? "%" : "");
}

function recordTitle(metric: string, group: string) {
  if (metric === "kdr") return "K/D ratio";
  if (metric === "worst_kdr") return "Lowest K/D ratio";
  if (metric === "mvp_efficiency") return "MVP rate";
  if (group === "Career") {
    if (metric === "games") return "Games played";
    if (metric === "kills") return "Career kills";
    if (metric === "round_kills") return "Kills in one round";
    if (metric === "round_damage") return "Damage in one round";
  }
  if (group === "Streaks") return metric === "wins" ? "Winning streak" : "Losing streak";
  if (group === "Per game" && ["kills", "deaths", "damage", "captures"].includes(metric))
    return label(metric) + " / game";
  return label(metric);
}

function RecordBoard({ metric, group, rows, roster }: {
  metric: string;
  group: string;
  rows: Row[];
  roster: Map<string, Identity>;
}) {
  const supporters = useSupporters();
  const high = Math.max(0, ...rows.map(row => row.value));
  const blue = ["Per game", "Round", "Match"].includes(group) ||
    /^(round_)|_per_|kdr|conversion/.test(metric);
  const Icon = metric === "games" ? Gamepad2 : metric.includes("kdr") ? Scale :
    metric.includes("damage") ? Zap : metric.includes("time") ? Timer :
    /caps|captures|touches|conversion/.test(metric) ? Flag :
    metric === "kills" ? Skull : metric.includes("kills") ? Crosshair :
    /wins|mvp|win_rate/.test(metric) ? Trophy : Activity;
  return (
    <section className={s.recordBoard} data-blue={blue}>
      <h3><Icon aria-hidden="true" size={20} />{recordTitle(metric, group)}</h3>
      {!rows.length && <p>No records yet.</p>}
      {rows.map((r, i) => {
        const name = r.player || "Unknown";
        const identity = <>
          <Avatar person={r.id ? roster.get(String(r.id)) : undefined} name={name} />
          <span className={s.recordName}>
            <span>{name}</span>
            {r.id && supporters?.has(String(r.id)) && <Gem />}
          </span>
        </>;
        return (
          <div className={s.recordRow} key={i}>
            <small>{i + 1}</small>
            <div className={s.recordPlayer}>
              {r.id ? <a href={profile(r.id)}>{identity}</a> : <span>{identity}</span>}
              {!r.match_id && <span className={s.recordTrack} aria-hidden="true">
                <span style={{width: (high ? 100 * r.value / high : 0) + "%"}} />
              </span>}
            </div>
            {r.match_id && (
              <a className={s.recordMatch} href={"match.html?id=" + encodeURIComponent(r.match_id)}>
                {r.map && <MapImage name={r.map} />}
                <span>{r.map}<small>#{r.match_id}{r.round_num != null && " · R" + r.round_num}</small></span>
              </a>
            )}
            <div className={s.recordValue}>
              <strong>{recordValue(r, metric)}</strong>
              {!r.match_id && metric !== "games" && r.matches != null && (
                <small>{metric === "mvp_efficiency" && r.secondary != null && fmt(r.secondary) + " MVPs / "}{fmt(r.matches)} games</small>
              )}
            </div>
          </div>
        );
      })}
    </section>
  );
}

const defensiveClasses = new Set(["soldier", "demoman", "engineer", "hwguy"]);
const hiddenDefenseRecords = new Set(["caps", "flag_time", "touches", "initial_touches", "conc_jumps"]);

function Records({ a, per }: { a: Report; per: boolean }) {
  const [roundClass, setRoundClass] = useState("");
  const groups: Record<string, Group> = per
    ? { "Per game": a.per_game }
    : {
        Career: a.combat,
        Flags: a.flags,
        Classes: a.roles,
        Round: a.rounds_by_class?.[roundClass] ?? a.rounds,
        Match: a.matches,
        Streaks: a.streaks,
        Chaos: a.chaos,
      };
  const [group, set] = useState(Object.keys(groups)[0]);
  const players = usePlayers();
  const roster = new Map<string, Identity>(players.data?.all.map(p => [p.id, p]));
  return (
    <>
      <div className={s.row}>
        <h2>{per ? <>Efficiency <em>leaders</em></> : <>Player <em>records</em></>}</h2>
        <small>
        {group === "Round" && roundClass
          ? "Single-class rounds in completed matches only."
          : group === "Streaks"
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
        </small>
      </div>
      {!per && (
        <div className={s.recordCategories} role="group" aria-label="Record category">
          {Object.keys(groups).map(k => (
            <button key={k} aria-pressed={group === k} onClick={() => set(k)}>{k}</button>
          ))}
        </div>
      )}
      {group === "Round" && a.rounds_by_class && (
        <div className={s.recordCategories} role="group" aria-label="Round class">
          {["", ...Object.keys(a.rounds_by_class)].map(name => (
            <button key={name} aria-pressed={roundClass === name} onClick={() => setRoundClass(name)}>
              {!name ? "All classes" : name === "hwguy" ? "HWGuy" : label(name)}
            </button>
          ))}
        </div>
      )}
      <div className={s.recordGrid}>
        {Object.entries(groups[group])
          .filter(([metric]) => group !== "Round" || !defensiveClasses.has(roundClass) || !hiddenDefenseRecords.has(metric))
          .map(([metric, rows]) => (
            <RecordBoard key={metric} metric={metric} group={group} rows={rows} roster={roster} />
          ))}
      </div>
    </>
  );
}
function ExplorerRanks({ rows, players }: { rows: Row[]; players?: Map<string, Identity> }) {
  const supporters = useSupporters();
  const [expanded, expand] = useState(false);
  const high = Math.max(1, ...rows.map(row => row.value));
  if (!rows.length) return <p>No records yet.</p>;
  return (
    <>
      {rows.slice(0, expanded ? rows.length : 5).map((row, i) => {
        const name = row.player || "Unknown";
        const person = <>
          <Avatar name={name} person={row.id ? players?.get(String(row.id)) : undefined} />
          <span>{name}</span>
          {row.id && supporters?.has(String(row.id)) && <Gem />}
        </>;
        return (
          <div className={s.explorerRank} key={(players ? row.id : row.map) ?? i}>
            <small>{i + 1}</small>
            {players ? (
              row.id ? <a className={s.leaderName} href={profile(row.id)}>{person}</a>
                : <span className={s.leaderName}>{person}</span>
            ) : (
              <a className={s.mapName} href={mapLink(row.map!)}>
                <MapImage name={row.map!} />{row.map}
              </a>
            )}
            <span className={s.explorerTrack} aria-hidden="true">
              <span style={{width: 100 * row.value / high + "%"}} />
            </span>
            <strong title={row.matches != null ? fmt(row.matches) + " games" : undefined}>{fmt(row.value)}</strong>
          </div>
        );
      })}
      {rows.length > 5 && (
        <button className={s.expandMaps} aria-expanded={expanded} onClick={() => expand(!expanded)}>
          {expanded ? "Show top 5" : "Show all " + rows.length + " maps"}
        </button>
      )}
    </>
  );
}

function Explorer({ a, maps }: { a: Report; maps: boolean }) {
  const key = maps ? "map" : "weapon";
  const rows = maps ? a.maps.details : a.weapons.totals.filter(row => weaponIds.includes(row.weapon!));
  const ids = maps ? rows.map(row => row.map!) : weaponIds;
  const [standing, rankBy] = useState<
    "matches" | "total_kills" | "average_team_score"
  >("matches");
  const [choice, set] = useState("");
  const players = usePlayers();
  const roster = new Map<string, Identity>(players.data?.all.map(p => [p.id, p]));
  const id = ids.includes(choice) ? choice : rows[0]?.[key] ?? ids[0];
  if (!id) return <p>No records available.</p>;
  const entry = rows.find(r => r[key] === id);
  const leaders = (maps ? a.maps : a.weapons).leaders.filter(r => r[key] === id);
  const rankings = maps ? a.maps.details
    .filter(r => r[standing] != null && (standing !== "average_team_score" ||
      r.matches! >= a.qualification.minimum_map_games))
    .map(r => ({ ...r, value: r[standing]! }))
    .sort((a, b) => b.value - a.value)
    : a.weapons.maps.filter(r => r.weapon === id);
  const display = (value: string) => maps ? value : names[value] || value;
  const featured = maps ? ids.slice(0, 5) : ids;
  if (!featured.includes(id)) featured[featured.length - 1] = id;
  const stats = entry ? [
    ["Games", fmt(entry.matches)],
    ["Total kills", fmt(maps ? entry.total_kills : entry.value)],
    [maps ? "Games · 30 days" : "Kills · 30 days", fmt(entry.last_30_days)],
    [maps ? "Games · 90 days" : "Kills · 90 days", fmt(entry.last_90_days)],
  ] : [];
  if (maps && entry) stats.push(["Avg team score", fmt(entry.average_team_score)]);
  return (
    <div className={s.explorer}>
      <div className={s.row}>
        <h2>{maps ? "Map" : "Weapon"} <em>records</em></h2>
        <select aria-label={maps ? "Browse all maps" : "Browse all weapons"}
          value={id} onChange={e => set(e.target.value)}>
          {ids.map(value => <option key={value} value={value}>{display(value)}</option>)}
        </select>
      </div>
      <div className={s.artPicker} data-maps={maps}>
        {featured.map(value => (
          <button key={value} data-weapon={maps ? undefined : value}
            aria-pressed={id === value} onClick={() => set(value)}>
            {maps ? <MapImage name={value} preview={false} /> : <img src={thumbnail(value)} alt="" />}
            <b>{display(value)}</b>
          </button>
        ))}
      </div>
      <section className={s.selection} aria-live="polite">
        {maps ? <MapImage name={id} preview={false} /> : <WeaponViewer id={id} />}
        <div>
          <div className={s.row}>
            <h3>{display(id)}</h3>
            {maps && <a href={mapLink(id)}>Open map ↗</a>}
          </div>
          {!entry && <p>No recorded stats for this weapon.</p>}
          <dl>
            {stats.map(([title, value]) => <div key={title}><dt>{title}</dt><dd>{value}</dd></div>)}
          </dl>
        </div>
      </section>
      <div className={s.explorerBoards}>
        <section>
          <header><h3>Player <em>kills</em></h3></header>
          <ExplorerRanks rows={leaders} players={roster} />
        </section>
        <section>
          <header>
            <h3>{maps ? <>Map <em>rankings</em></> : <>Kills by <em>map</em></>}</h3>
            {maps && (
              <select aria-label="Rank maps by" value={standing}
                onChange={e => rankBy(e.target.value as typeof standing)}>
                <option value="matches">Most played</option>
                <option value="total_kills">Total kills</option>
                <option value="average_team_score">Average team score</option>
              </select>
            )}
          </header>
          <ExplorerRanks rows={rankings} />
          {maps && <small>Maps with {standing === "average_team_score"
            ? Math.max(a.qualification.minimum_map_games, a.qualification.minimum_map_archive_games)
            : a.qualification.minimum_map_archive_games}+ games</small>}
        </section>
      </div>
    </div>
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
