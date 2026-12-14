import { useState } from "react";
import { ArrowRight, ChevronRight, Search } from "lucide-react";
import { type Match, site, useResults } from "./feeds";
import s from "./home.module.css";

const maps = import.meta.glob<string>("../../../assets/images/maps/*.webp", {
  eager: true,
  import: "default",
});
const date = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

function MapImage({ name }: { name: string }) {
  const src = maps["../../../assets/images/maps/" + name + ".webp"];
  return src ? (
    <img loading="lazy" src={src} alt="" />
  ) : (
    <span className={s.noImage} />
  );
}

function Report({ match }: { match: Match }) {
  return (
    <aside className={s.report} aria-label="Selected match">
      <div className={s.banner}>
        <MapImage name={match.map_name} />
        <div>
          <small>Match #{match.id}</small>
          <h3>{match.map_name}</h3>
        </div>
      </div>
      <div className={s.teams}>
        {(["blue", "red"] as const).map((team) => (
          <div key={team} className={s[team]}>
            <h4>
              {team}{" "}
              <span>
                {match[team === "blue" ? "score_blue" : "score_red"] ?? "—"}
              </span>
            </h4>
            {match[team === "blue" ? "blueTeam" : "redTeam"].map((player) => (
              <a
                key={player.id}
                href={site + "/player.html?id=" + encodeURIComponent(player.id)}
              >
                {player.name}
              </a>
            ))}
          </div>
        ))}
      </div>
      <a
        className={s.action}
        href={site + "/match.html?id=" + encodeURIComponent(match.id)}
      >
        Full match report <ArrowRight size={18} />
      </a>
    </aside>
  );
}

export function Results() {
  const { data, isError, refetch } = useResults();
  const [selected, select] = useState<string>();
  const [term, search] = useState("");
  const rows =
    data?.filter((m) =>
      [m.id, m.map_name, ...m.blueTeam.concat(m.redTeam).map((p) => p.name)]
        .join(" ")
        .toLowerCase()
        .includes(term.trim().toLowerCase()),
    ) ?? [];
  const current = rows.find((m) => m.id === selected) ?? rows[0];

  return (
    <section className={s.wrap}>
      <div className={s.heading}>
        <h2>Recent matches</h2>
        <a href={site + "/matches.html"}>
          All matches <ArrowRight size={16} />
        </a>
      </div>
      {isError && (
        <p role="alert">
          Results unavailable. <button onClick={() => refetch()}>Retry</button>
        </p>
      )}
      {!data && !isError && <p>Loading results…</p>}
      {data && (
        <div className={s.board}>
          <div>
            <label className={s.search}>
              <Search size={17} />
              <input
                type="search"
                aria-label="Search recent matches"
                placeholder="Find a player, map or match ID"
                value={term}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            {!current && (
              <p>
                {data.length
                  ? "No matching results in the latest pickups."
                  : "No completed pickups yet."}
              </p>
            )}
            {rows.map((m) => (
              <div key={m.id}>
                <button
                  className={s.row}
                  aria-pressed={m === current}
                  onClick={() => select(m.id)}
                >
                  <MapImage name={m.map_name} />
                  <span>
                    <b>{m.map_name}</b>
                    <small>
                      {m.created_at
                        ? date.format(
                            new Date(
                              Number(m.created_at) *
                                (m.created_at < 1e12 ? 1000 : 1),
                            ),
                          )
                        : "Time unavailable"}
                    </small>
                  </span>
                  <span
                    className={s.blue}
                    aria-label={`Blue ${m.score_blue ?? "unavailable"}`}
                  >
                    {m.score_blue ?? "—"}
                  </span>
                  <span
                    className={s.red}
                    aria-label={`Red ${m.score_red ?? "unavailable"}`}
                  >
                    {m.score_red ?? "—"}
                  </span>
                  <ChevronRight size={16} />
                </button>
                {m === current && (
                  <div className={s.inline}>
                    <Report match={m} />
                  </div>
                )}
              </div>
            ))}
          </div>
          {current && (
            <div className={s.side}>
              <Report match={current} />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
