import { useState } from "react";
import { useData } from "./players";
import { Failure } from "./PlayerUI";
import { site } from "./feeds";
import s from "./players.module.css";

type Detail = {
  source: { granularAvailable: boolean };
  sample: {
    enemyKills: number;
    teamKills: number;
    flagCarrierKills: number;
    concededKills: number;
  };
  classSummary: {
    class: string;
    matches: number;
    wins: number;
    losses: number;
    ties: number;
  }[];
  favoriteVictims: { victimName: string; kills: number }[];
  biggestRivals: { attackerName: string; kills: number }[];
  aliasHistory: { name: string; kills: number }[];
  roleClassTime: { role: string; class: string; hours: number }[];
};
type Log = {
  hasMore: boolean;
  events: {
    id: number;
    matchId: string;
    map: string;
    round: number;
    eventTimeText: string;
    attacker: { class: string; name: string };
    victim: { name: string };
  }[];
};
export function Events({ path }: { path: string }) {
  const [params, filter] = useState("");
  const [offset, page] = useState(0);
  const { data, isError, refetch } = useData<Detail>(
    path + "/granular?includeSample=1&limit=20&" + params,
  );
  const log = useData<Log>(
    path + "/granular/events?limit=20&offset=" + offset + "&" + params,
    !!data?.source.granularAvailable,
  );
  return (
    <section>
      <h2>Match events</h2>
      <form
        className={s.filters}
        onSubmit={(e) => {
          e.preventDefault();
          const q = new URLSearchParams();
          new FormData(e.currentTarget).forEach((v, k) => {
            if (String(v).trim()) q.set(k, String(v).trim());
          });
          filter(q.toString());
          page(0);
        }}
        onReset={() => {
          filter("");
          page(0);
        }}
      >
        {["map", "server", "matchId", "class"].map((key, i) => (
          <input
            key={key}
            name={key}
            placeholder={["Map name", "Server name", "Match ID", "Class"][i]}
            aria-label={key}
          />
        ))}
        <button className={s.cta}>Apply filters</button>
        <button type="reset">Reset</button>
      </form>
      {isError ? (
        <Failure retry={refetch} what="event data" />
      ) : !data ? (
        <p>Loading match events…</p>
      ) : !data.source.granularAvailable ? (
        <p>No event coverage available.</p>
      ) : (
        <>
          <p>
            {data.sample.enemyKills ?? "—"} enemy kills ·{" "}
            {data.sample.teamKills ?? "—"} team kills ·{" "}
            {data.sample.flagCarrierKills ?? "—"} flag carrier kills
          </p>
          <div className={s.split}>
            {Object.entries({
              "Most frequent victims": data.favoriteVictims.map((p) => [
                p.victimName,
                p.kills,
              ]),
              "Biggest rivals": data.biggestRivals.map((p) => [
                p.attackerName,
                p.kills,
              ]),
              "Aliases · kills": data.aliasHistory.map((p) => [
                p.name,
                p.kills,
              ]),
              "Class records · W–L–T": data.classSummary.map((p) => [
                p.class,
                [p.wins, p.losses, p.ties].join("–"),
              ]),
              "Role time": data.roleClassTime.map((p) => [
                p.role + " · " + p.class,
                p.hours + "h",
              ]),
            }).map(
              ([label, rows]) =>
                rows.length > 0 && (
                  <details key={label}>
                    <summary>{label}</summary>
                    {rows.map(([name, v], i) => (
                      <div key={i} className={s.between}>
                        <span>{name || "Unknown"}</span>
                        <strong>{v}</strong>
                      </div>
                    ))}
                  </details>
                ),
            )}
          </div>
          <h2>Event log</h2>
          {log.isError ? (
            <Failure retry={log.refetch} what="the log" />
          ) : !log.data ? (
            <p>Loading events…</p>
          ) : !log.data.events.length ? (
            <p>No events for these filters.</p>
          ) : (
            log.data.events.map((e) => (
              <a
                className={s.row}
                key={e.id}
                href={site + "/match.html?id=" + encodeURIComponent(e.matchId)}
              >
                <small>{e.matchId}</small>
                <b>{e.map}</b>
                <span>
                  R{e.round} · {e.eventTimeText}
                </span>
                <span>{e.attacker.class || "Unknown class"}</span>
                <span>{e.victim.name || "Unknown"}</span>
              </a>
            ))
          )}
          <div className={s.between}>
            <button disabled={!offset} onClick={() => page(offset - 20)}>
              Previous
            </button>
            <small>Page {1 + offset / 20}</small>
            <button
              disabled={!log.data?.hasMore}
              onClick={() => page(offset + 20)}
            >
              Next
            </button>
          </div>
        </>
      )}
    </section>
  );
}
