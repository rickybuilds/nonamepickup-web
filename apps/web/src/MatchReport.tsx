import Dashboard from "./Dashboard";
import { usePlayers, matches, profile, query } from "./players";
import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Trophy } from "lucide-react";
import { read, site, useQueue } from "./feeds";
import { Failure } from "./PlayerUI";
import { MapImage } from "./Results";
import { arena, when, type Fixture } from "./MatchList";
import p from "./players.module.css";
import h from "./home.module.css";
import s from "./match.module.css";

type Detail = Fixture & {
  hampalyzer_url?: string;
  tfcstats_url?: string;
  rounds: { duration_seconds: number }[];
  player_stats: { player_key: string; display_name: string }[];
  match_mvps: { mvp_display_name: string; display_score?: number }[];
  mvp_source: string;
};
function clock(t: number) {
  return Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");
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
      </div>
    </main>
  );
}
