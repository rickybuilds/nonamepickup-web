import { Radio, ArrowUpRight } from "lucide-react";
import { type Live, type Match, usePending, useQueue, site } from "./feeds";
import s from "./home.module.css";

function score(live: Live, match?: Match) {
  const blue = live.score_blue ?? live.blue_score;
  const red = live.score_red ?? live.red_score;
  if (blue != null || red != null) return [blue, red];
  const half = live.halfScores?.[0];
  if (live.currentScore != null && Number(live.round) === 1)
    return [live.currentScore, 0];
  if (live.currentScore != null && Number(live.round) === 2) {
    const first =
      half && (half.blue != null || half.red != null)
        ? Math.max(half.blue ?? 0, half.red ?? 0)
        : match?.score_blue;
    return [first, live.currentScore];
  }
  return [match?.score_blue, match?.score_red];
}

export function LiveBoard() {
  const queue = useQueue();
  const pending = usePending();
  const snapshots = queue.isError ? [] : (queue.data?.liveMatches ?? []);
  const matches = pending.isError ? [] : (pending.data ?? []);
  const live: Live[] = [
    ...snapshots,
    ...matches
      .filter(
        (m) =>
          !snapshots.some(
            (l) => l.match_id === m.id || (!l.match_id && l.map === m.map_name),
          ),
      )
      .map((m) => ({ match_id: m.id })),
  ];
  if (!live.length)
    return (
      <a className={s.offline} href={site + "/live.html"}>
        <Radio size={17} />
        {queue.isPending || pending.isPending
          ? "Checking servers…"
          : queue.isError || pending.isError
            ? "Check live status"
            : "No active matches"}{" "}
        <ArrowUpRight size={16} />
      </a>
    );
  return (
    <div className={s.onAir}>
      {live.map((l, i) => {
        const match = matches.find((m) => m.id === l.match_id);
        const [blue, red] = score(l, match);
        return (
          <a key={l.serverKey ?? l.match_id ?? i} href={site + "/live.html"}>
            <div className={s.broadcast}>
              <Radio size={16} /> Live now{" "}
              <span>
                {[l.round && "Round " + l.round, l.timeleft]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </div>
            <div className={s.scoreline}>
              <strong>{l.map || match?.map_name || "Pickup"}</strong>
              <span
                className={s.blue}
                aria-label={"Blue " + (blue ?? "unavailable")}
              >
                {blue ?? "—"}
              </span>{" "}
              <span
                className={s.red}
                aria-label={"Red " + (red ?? "unavailable")}
              >
                {red ?? "—"}
              </span>
            </div>
            <div className={s.watch}>
              Watch live <ArrowUpRight size={16} />
            </div>
          </a>
        );
      })}
    </div>
  );
}
