import Dashboard from "./Dashboard";
import { query } from "./players";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Trophy } from "lucide-react";
import { read, site, showClassic, useQueue } from "./feeds";
import { reportPlayerId } from "./matchIdentity";
import { SupporterGem, MatchFailure } from "./PlayerUI";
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
  match_mvps: { mvp_player_key?: string; mvp_display_name: string; display_score?: number }[];
  mvp_source: string;
};
function clock(t: number) {
  return Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");
}
function MatchTools() {
  const { data: queue } = useQueue();
  return (
    <div className="report-tools">
      <a href="matches.html" className={h.label}>
        ← Match archive
      </a>
      {queue && (
        <a className="report-queue" href="live.html">
          Pickup queue · {queue.count}/{queue.max}
        </a>
      )}
    </div>
  );
}
export default function MatchReport() {
  const id = query.get("id")?.trim() || query.get("match")?.trim() || "";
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
          <MatchFailure retry={refetch} />
        ) : (
          <p>Loading report…</p>
        )}
      </main>
    );
  const scoreResult =
    m.score_blue == null || m.score_red == null
      ? null
      : m.score_blue === m.score_red
        ? "TIE"
        : m.score_blue > m.score_red ? "BLUE" : "RED";
  const playerId = reportPlayerId(m);
  const duration =
    m.rounds.length &&
    m.rounds.every(
      (r) => r.duration_seconds != null && Number.isFinite(+r.duration_seconds),
    )
      ? m.rounds.reduce((total, r) => total + Number(r.duration_seconds), 0)
      : null;
  return (
    <main className="report-main">
      <aside aria-label="Match summary">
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
              <div className={s.score + " report-score"}>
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
            {m.status === "completed" && (
              !scoreResult ? (
                <p>The final score is incomplete in the archive.</p>
              ) : m.winner && m.winner !== scoreResult ? (
                <p>The score and recorded result disagree. Standings use the recorded result.</p>
              ) : null
            )}
            <div className={p.links + " report-links"}>
              {m.status === "in_progress" && (
                <a href={"live.html?match=" + encodeURIComponent(m.id)}>
                  Watch live →
                </a>
              )}
              {m.status === "completed" && (
                <a href={"round-playback.html?match=" + encodeURIComponent(m.id)}>
                  Round playback →
                </a>
              )}
              {m.status === "completed" && (
                <a href={"defense-iq.html?match=" + encodeURIComponent(m.id)}>
                  Defense IQ →
                </a>
              )}{" "}
              <a href={"mvp-breakdown.html?id=" + encodeURIComponent(m.id)}>
                MVP breakdown →
              </a>
              {m.hampalyzer_url && <a href={m.hampalyzer_url} target="_blank" rel="noopener noreferrer">Hampalyzer ↗</a>}
              {m.tfcstats_url && <a href={m.tfcstats_url} target="_blank" rel="noopener noreferrer">TFCStats ↗</a>}
              {showClassic && (
                <a href={site + "/match.html?id=" + encodeURIComponent(m.id)}>
                  Classic report ↗
                </a>
              )}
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
                  {x.mvp_display_name}<SupporterGem id={playerId(x.mvp_player_key, x.mvp_display_name)} />
                  {x.display_score != null
                    ? " · " + x.display_score + " pts"
                    : ""}
                </span>
              ))}
            </div>
          )}
        </div>
      </aside>
      <div className="report-width">
        <Dashboard game={m} />
      </div>
    </main>
  );
}
