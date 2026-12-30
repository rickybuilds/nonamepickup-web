import { ChevronRight } from "lucide-react";
import { type Match } from "./feeds";
import { MapImage } from "./Results";
import { profile } from "./players";
import { Gem, useSupporters } from "./PlayerUI";
import s from "./match.module.css";

export type Fixture = Match & { winner: string | null };
export const report = (id: string) => "match.html?id=" + encodeURIComponent(id);
export const arena = (map: string) => "map.html?map=" + encodeURIComponent(map);
export const gap = (m: Match) =>
  m.score_blue == null || m.score_red == null
    ? null
    : Math.abs(m.score_blue - m.score_red);
export const when = (ts: number) =>
  ts
    ? new Date(ts * 1000).toLocaleString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "Time unavailable";
export function includes(m: Fixture, q: string) {
  return [
    m.id,
    m.map_name,
    ...m.blueTeam.concat(m.redTeam).flatMap((p) => [p.name, p.id]),
  ]
    .join(" ")
    .toLowerCase()
    .includes(q.toLowerCase().trim());
}
export function MatchList({ rows, openReport = false }: { rows: Fixture[]; openReport?: boolean }) {
  const supporters = useSupporters();
  if (!rows.length) return <p>No matches found.</p>;
  return (
    <div className={s.list}>
      {rows.map((m) => (
        <article key={m.id} className={s.fixture}>
          <a href={report(m.id)} className={s.thumb}>
            <MapImage name={m.map_name} />
            <span>
              <b>{m.map_name || "Unknown map"}</b>
              <small>{when(m.created_at)}</small>
            </span>
          </a>
          <div className={s.rosters}>
            {(["blueTeam", "redTeam"] as const).map((side) => (
              <div
                key={side}
                aria-label={side === "blueTeam" ? "Blue team" : "Red team"}
              >
                {m[side].map((p) => (
                  <a key={p.id} href={openReport ? report(m.id) + "&player=" + encodeURIComponent(p.id) : profile(p.id)}>
                    {p.name}
                    {supporters?.has(p.id) && <Gem />}
                  </a>
                ))}
              </div>
            ))}
          </div>
          <a href={report(m.id)} className={s.result}>
            <div>
              <small>
                {m.status === "completed"
                  ? "#" + m.id
                  : m.status.replaceAll("_", " ")}
              </small>
              <span className={s.blue}>{m.score_blue ?? "—"}</span>{" "}
              <span className={s.red}>{m.score_red ?? "—"}</span>
            </div>
            <ChevronRight size={18} />
          </a>
        </article>
      ))}
    </div>
  );
}
export function Pager({
  page,
  total,
  move,
}: {
  page: number;
  total: number;
  move: (p: number) => void;
}) {
  if (total < 2) return null;
  return (
    <div className={s.pager}>
      <button disabled={page <= 1} onClick={() => move(page - 1)}>
        ← Previous
      </button>
      <label>
        Page{" "}
        <select
          aria-label="Page"
          value={page}
          onChange={(e) => move(Number(e.target.value))}
        >
          {Array.from({ length: total }, (_, i) => (
            <option key={i}>{i + 1}</option>
          ))}
        </select>{" "}
        of {total}
      </label>
      <button disabled={page >= total} onClick={() => move(page + 1)}>
        Next →
      </button>
    </div>
  );
}
