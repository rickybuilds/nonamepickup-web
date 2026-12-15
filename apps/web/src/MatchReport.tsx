import Dashboard from "./Dashboard";
import { usePlayers, matches } from "./players";
import { useQueue } from "./feeds";
import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Trophy } from "lucide-react";
import { read, site } from "./feeds";
import { signed, profile, query, type Identity } from "./players";
import { Failure, Avatar, Gem, useSupporters } from "./PlayerUI";
import { MapImage } from "./Results";
import { arena, when, type Fixture } from "./MatchList";
import p from "./players.module.css";
import h from "./home.module.css";
import s from "./match.module.css";

type Roster = Identity & {
  name: string;
  hidden: boolean;
  before: number | null;
  after: number | null;
  delta: number | null;
};
type Round = {
  round_num: number;
  duration_seconds: number;
  team1_score: number;
  team2_score: number;
  offense_team: string;
  defense_team: string;
};
type Stats = {
  display_name: string;
  player_key: string;
  team: string;
  main_class: string;
  kills: number;
  deaths: number;
  damage: number;
  damage_taken: number;
  team_damage: number;
  team_kills: number;
  caps: number;
  touches: number;
  initial_touches: number;
  flag_time_seconds: number;
  conc_jumps: number;
};
type Split = {
  round_num: number;
  team_name: string;
  role: string;
  deaths_by_enemy: number;
  deaths_by_team: number;
  suicides: number;
  enemy_damage: number;
  damage_taken_enemy: number;
  damage_taken_team: number;
  flag_captures: number;
  flag_touches: number;
} & Pick<
  Stats,
  | "player_key"
  | "display_name"
  | "kills"
  | "team_damage"
  | "team_kills"
  | "flag_time_seconds"
  | "conc_jumps"
  | "initial_touches"
>;
type Cap = {
  team: string;
  time_seconds: number;
  capper_name: string | null;
  touches: number | null;
  cap_num: number;
};
type Detail = Omit<Fixture, "blueTeam" | "redTeam"> & {
  blueTeam: Roster[];
  redTeam: Roster[];
  hampalyzer_url?: string;
  tfcstats_url?: string;
  rounds: Round[];
  player_stats: Stats[];
  round_player_stats: Split[];
  match_mvps: { mvp_display_name: string; display_score?: number }[];
  mvp_source: string;
  capTimeline: Cap[];
};
function clock(t: number) {
  return Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");
}
function Team({ members, blue }: { members: Roster[]; blue: boolean }) {
  const supporters = useSupporters();
  return (
    <section className={s.team} data-blue={blue}>
      <h2>{blue ? "Blue" : "Red"} team</h2>
      {members.map((r) => (
        <a key={r.id} href={profile(r.id)}>
          <Avatar name={r.name} person={r} />
          <b>
            {r.name} {supporters?.has(r.id) && <Gem />}
          </b>
          {r.hidden ? (
            <small>Private</small>
          ) : (
            <span>
              {r.before ?? "—"} → {r.after ?? "—"}{" "}
              <strong>{signed(r.delta)}</strong>
            </span>
          )}
        </a>
      ))}
      {!members.length && <p>No roster available.</p>}
    </section>
  );
}
function Replay({ id, n }: { id: string; n: number }) {
  const { data } = useQuery({
    queryKey: ["playback", id, n],
    queryFn: async ({ signal }) => {
      const res = await fetch(
        "/api/pickup-replays/viewer/" +
          encodeURIComponent(id) +
          "/" +
          n +
          "/availability",
        { signal },
      );
      return res.ok && (await res.json()).available === true;
    },
    staleTime: 120000,
  });
  return data ? (
    <a
      href={
        site +
        "/round-playback.html?match=" +
        encodeURIComponent(id) +
        "&round=" +
        n
      }
    >
      Watch round {n} ↗
    </a>
  ) : null;
}
function Timeline({ m }: { m: Detail }) {
  const rounds = [...m.rounds].sort((a, b) => a.round_num - b.round_num);
  const events = [...m.capTimeline]
    .filter((e) => e.time_seconds != null && e.time_seconds >= 0)
    .sort((a, b) => a.time_seconds - b.time_seconds);
  if (!rounds.length && !events.length) return null;
  let end = 0,
    valid = true;
  const ranges = rounds.map((round, i) => {
    const start = end;
    end += round.duration_seconds;
    valid =
      valid &&
      round.round_num === i + 1 &&
      round.duration_seconds > 0 &&
      rounds[i + 1]?.round_num !== round.round_num;
    return { round, start, end, valid };
  });
  const extent = Math.max(1, end, ...events.map((e) => e.time_seconds));
  return (
    <section className={s.timeline}>
      <h2>Capture timeline</h2>
      <div className={s.rounds}>
        {ranges.map(({ round: r }) => (
          <div key={r.round_num}>
            <strong>Round {r.round_num}</strong> · {clock(r.duration_seconds)}{" "}
            <small>
              {r.offense_team} offense · {r.defense_team} defense
            </small>
            {[1, 2].includes(r.round_num) && (
              <Replay id={m.id} n={r.round_num} />
            )}
          </div>
        ))}
      </div>
      {!events.length ? (
        <p>No captures recorded.</p>
      ) : (
        <>
          {["blue", "red"].map((side) => (
            <div className={s.lane} key={side}>
              <b className={s[side]}>{side}</b>
              <div>
                {ranges
                  .filter((r) => r.valid && r.end < extent)
                  .map((r) => (
                    <i
                      key={r.end}
                      style={{ left: (100 * r.end) / extent + "%" }}
                    />
                  ))}
                {events.map(
                  (e, i) =>
                    e.team?.toLowerCase() === side && (
                      <span
                        className={s[side]}
                        key={i}
                        title={
                          clock(e.time_seconds) +
                          " · " +
                          (e.capper_name || "Capture")
                        }
                        style={{ left: (100 * e.time_seconds) / extent + "%" }}
                      />
                    ),
                )}
              </div>
            </div>
          ))}
          <details>
            <summary>Capture log · {events.length}</summary>
            {events.map((e, i) => {
              const r = ranges.find(
                (r) =>
                  r.valid &&
                  e.time_seconds >= r.start &&
                  e.time_seconds <= r.end,
              );
              const known =
                r &&
                !(
                  e.time_seconds === r.end &&
                  [...rounds, ...m.round_player_stats].some(
                    (x) => x.round_num > r.round.round_num,
                  )
                );
              return (
                <div className={s.pair} key={i}>
                  <span>
                    {known
                      ? "R" +
                        r.round.round_num +
                        " · " +
                        clock(e.time_seconds - r.start)
                      : "Match · " + clock(e.time_seconds)}
                  </span>
                  <b className={s[e.team?.toLowerCase()]}>
                    {e.team} · {e.capper_name || "Unknown player"}
                  </b>
                  <small>
                    {e.touches != null ? e.touches + " touches" : ""}
                  </small>
                </div>
              );
            })}
          </details>
        </>
      )}
    </section>
  );
}
const fields = {
  Kills: "kills",
  Deaths: "deaths",
  Damage: "damage",
  Taken: "damage_taken",
  Caps: "caps",
  Touches: "touches",
  First: "initial_touches",
  "Flag time": "flag_time_seconds",
  "Team kills": "team_kills",
  "Team damage": "team_damage",
  "Conc jumps": "conc_jumps",
} as const;
function Scores({ m }: { m: Detail }) {
  const [round, set] = useState(0);
  const [sort, order] = useState<keyof typeof fields>("Kills");
  const [desc, reverse] = useState(true);
  const choices = [
    ...new Set(m.round_player_stats.map((r) => r.round_num)),
  ].sort();
  const rows: Stats[] = round
    ? m.round_player_stats
        .filter((r) => r.round_num === round)
        .map((r) => ({
          ...r,
          team: r.team_name,
          main_class: r.role,
          deaths: r.deaths_by_enemy + r.deaths_by_team + r.suicides,
          damage: r.enemy_damage,
          damage_taken: r.damage_taken_enemy + r.damage_taken_team,
          caps: r.flag_captures,
          touches: r.flag_touches,
        }))
    : [...m.player_stats];
  const key = fields[sort];
  rows.sort((a, b) => (a[key] - b[key]) * (desc ? -1 : 1));
  return (
    <section>
      <div className={p.between}>
        <h2>Scoreboard</h2>
        <div className={p.tabs}>
          {[0, ...choices].map((n) => (
            <button key={n} aria-pressed={n === round} onClick={() => set(n)}>
              {n ? "R" + n : "Match"}
            </button>
          ))}
        </div>
      </div>
      {!rows.length ? (
        <p>Player stats are unavailable for this match.</p>
      ) : (
        <>
          <p>Names from game logs · Sorted by {sort.toLowerCase()}</p>
          <div className={p.scroll}>
            <table className={s.table}>
              <thead>
                <tr>
                  <th>Player</th>
                  <th>{round ? "Role" : "Class"}</th>
                  {(Object.keys(fields) as (keyof typeof fields)[]).map((k) => (
                    <th
                      key={k}
                      aria-sort={
                        sort === k
                          ? desc
                            ? "descending"
                            : "ascending"
                          : "none"
                      }
                    >
                      <button
                        onClick={() => {
                          reverse(k === sort ? !desc : true);
                          order(k);
                        }}
                      >
                        {k}
                        {sort === k ? (desc ? " ↓" : " ↑") : ""}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.player_key || i}>
                    <th>
                      {r.display_name}
                      <small className={s[r.team?.toLowerCase()]}>
                        {r.team}
                      </small>
                    </th>
                    <td>{r.main_class || "—"}</td>
                    {Object.values(fields).map((k) => (
                      <td key={k}>
                        {k === "flag_time_seconds"
                          ? clock(r[k])
                          : (r[k]?.toLocaleString() ?? "—")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
function QueueNotice() {
  const { data } = useQueue();
  if (!data) return null;
  const active = new Set<string>();
  function collect(value: unknown) {
    if (Array.isArray(value)) {
      value.forEach(collect);
      return;
    }
    if (!value || typeof value !== "object") return;
    for (const [key, id] of Object.entries(value)) {
      if (["id", "discord_id", "player_id"].includes(key) && id != null)
        active.add(String(id));
    }
  }
  for (const live of data.liveMatches ?? []) {
    for (const [key, value] of Object.entries(live)) {
      if (
        [
          "blue",
          "red",
          "team1",
          "team2",
          "blueTeam",
          "redTeam",
          "players",
        ].includes(key)
      )
        collect(value);
      if (key === "rosters" && value) Object.values(value).forEach(collect);
    }
  }
  const ready = data.players.filter((p) => !active.has(String(p.id))).length;
  return ready >= 5 ? (
    <a className="report-alert" href={site + "/live.html"}>
      <b>🔥 Queue heating up</b>
      {ready}/{data.max} players ready
    </a>
  ) : null;
}
function MatchTools() {
  const [term, set] = useState("");
  const { data: queue } = useQueue();
  return (
    <div className="report-tools">
      <a href="matches.html" className={h.label}>
        ← Match archive
      </a>
      {queue && (
        <a className="report-queue" href={import.meta.env.BASE_URL}>
          Pickup queue · {queue.count}/{queue.max}
        </a>
      )}
      <div className="report-lookup">
        <input
          type="search"
          placeholder="Search players…"
          aria-label="Search players"
          value={term}
          onChange={(e) => set(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") set("");
          }}
        />
        {term.trim() && <Found term={term.trim()} />}
      </div>
    </div>
  );
}
function Found({ term }: { term: string }) {
  const { data, isError, refetch } = usePlayers();
  const rows = data?.all
    .filter((p) => matches(p, term.toLowerCase()))
    .slice(0, 6);
  return (
    <div>
      {isError ? (
        <Failure what="players" retry={refetch} />
      ) : !rows ? (
        "Searching…"
      ) : !rows.length ? (
        "No player found"
      ) : (
        rows.map((p) => (
          <a key={p.id} href={profile(p.id)}>
            {p.player}
          </a>
        ))
      )}
    </div>
  );
}
export default function MatchReport() {
  const id = query.get("id")?.trim() || "";
  const {
    data: m,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["report", id],
    enabled: !!id,
    queryFn: async ({ signal }) =>
      (
        await read<{ match: Detail }>(
          "/api/match/" + encodeURIComponent(id),
          signal,
        )
      ).match,
    refetchInterval: (q) =>
      q.state.data?.status === "in_progress" ? 30000 : false,
  });
  useEffect(() => {
    if (m) document.title = m.map_name + " · " + m.id + " · NoName Pickups";
  }, [m]);
  if (!m)
    return (
      <main className={h.wrap}>
        <a href="matches.html">← Match archive</a>
        {!id ? (
          <p>Choose a match.</p>
        ) : isError ? (
          <Failure what="this report" retry={refetch} />
        ) : (
          <p>Loading report…</p>
        )}
      </main>
    );
  const duration =
    m.rounds.length &&
    m.rounds.every(
      (r) => r.duration_seconds != null && Number.isFinite(+r.duration_seconds),
    )
      ? m.rounds.reduce((total, r) => total + Number(r.duration_seconds), 0)
      : null;
  return (
    <main className="report-main">
      <div className={s.hero + " report-hero"}>
        <MapImage name={m.map_name} />
        <div className="report-width">
          <MatchTools />
          <div className={s.head}>
            <div>
              <h1>
                <a href={arena(m.map_name)}>{m.map_name || "Unknown map"} ↗</a>
              </h1>
              <p>
                #{m.id} · {when(m.created_at)} · {m.status.replaceAll("_", " ")}{" "}
                {duration != null && <> · Duration {clock(duration)}</>}
              </p>
            </div>
            <div className={s.score}>
              <strong className={s.blue}>{m.score_blue ?? "—"}</strong> /{" "}
              <strong className={s.red}>{m.score_red ?? "—"}</strong>
              <small>
                {m.status === "completed"
                  ? m.winner === "TIE"
                    ? "Tie"
                    : m.winner
                      ? m.winner + " wins"
                      : "Completed"
                  : m.status.replaceAll("_", " ")}
              </small>
            </div>
          </div>
          <div className={p.links}>
            {m.status === "in_progress" && (
              <a href={site + "/live.html"}>Watch live ↗</a>
            )}
            <a href={"mvp-breakdown.html?id=" + encodeURIComponent(m.id)}>
              MVP breakdown →
            </a>
            {m.hampalyzer_url && <a href={m.hampalyzer_url}>Hampalyzer ↗</a>}
            {m.tfcstats_url && <a href={m.tfcstats_url}>TFCStats ↗</a>}
            <a href={site + "/match.html?id=" + encodeURIComponent(m.id)}>
              Classic report ↗
            </a>
          </div>
        </div>
      </div>
      <div className="report-width">
        {m.match_mvps.length > 0 && (
          <div className={s.award}>
            <Trophy size={19} />
            <b>{m.mvp_source === "nn" ? "NoName" : "Hampalyzer"} MVP</b>
            {m.match_mvps.map((x, i) => (
              <span key={i}>
                {x.mvp_display_name}
                {x.display_score != null
                  ? " · " + x.display_score + " pts"
                  : ""}
              </span>
            ))}
          </div>
        )}
        <Dashboard game={m} />
        <QueueNotice />
        <div className={h.wrap + " report-extra"}>
          <h2>Rating changes</h2>
          <div className={s.teams}>
            <Team members={m.blueTeam} blue />
            <Team members={m.redTeam} blue={false} />
          </div>
          <Timeline m={m} />
          <Scores m={m} />
        </div>
      </div>
    </main>
  );
}
