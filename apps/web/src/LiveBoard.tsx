import { Radio, ArrowUpRight } from "lucide-react";
import { usePending, useQueue } from "./feeds";
import s from "./home.module.css";

import { sessions, watch } from "./liveData";
export function LiveBoard() {
  const queue = useQueue();
  const pending = usePending();
  const snapshots = queue.isError ? [] : (queue.data?.liveMatches ?? []);
  const matches = pending.isError ? [] : (pending.data ?? []);
  const live = sessions(snapshots, matches);
  if (!live.length)
    return (
      <a className={s.offline} href="live.html">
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
      {live.map(({ key, id, state: l, map, scores: [blue, red] }) => {
        return (
          <a key={key} href={watch(id, l.serverKey)}>
            <div className={s.broadcast}>
              <Radio size={16} /> Live now{" "}
              <span>
                {[l.round && "Round " + l.round, l.timeleft]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </div>
            <div className={s.scoreline}>
              <strong>{map}</strong>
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
