import { useRef, useState } from "react";
import { useData } from "./players";
import { names } from "./weaponNames";
import { MapImage } from "./Results";
import { SupporterGem, Failure } from "./PlayerUI";

import s from "./players.module.css";

const weaponLabel = (key: string) => Object.hasOwn(names, key) ? names[key] : key;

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
  classWeapons: { class: string; weapon: string; kills: number }[];
  favoriteVictims: {
    victimId: string | null;
    victimName: string;
    kills: number;
  }[];
  biggestRivals: {
    attackerId: string | null;
    attackerName: string;
    kills: number;
  }[];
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
    weapon: string;
    attacker: { discord_id?: string; class: string; name: string };
    victim: { discord_id?: string; name: string };
  }[];
};
export function Events({ path }: { path: string }) {
  const form = useRef<HTMLFormElement>(null);
  function drill(fields: Record<string, string>) {
    if (!form.current) return;
    for (const [key, value] of Object.entries(fields)) {
      const input = form.current.elements.namedItem(key);
      if (input instanceof HTMLInputElement) input.value = value;
    }
    form.current.requestSubmit();
  }
  const [params, filter] = useState(() => {
    const saved = new URLSearchParams(location.search);
    const fields = new URLSearchParams();
    for (const name of ["map","server","matchId","class","weapon","objective","victim","rival","official"]) {
      const value = saved.get("event_" + name);
      if (value) fields.set(name, value);
    }
    return fields.toString();
  });
  const current = new URLSearchParams(params);
  function apply(fields: URLSearchParams) {
    const url = new URL(location.href);
    for (const key of Array.from(url.searchParams.keys())) {
      if (key.startsWith("event_")) url.searchParams.delete(key);
    }
    fields.forEach((value, key) => url.searchParams.set("event_" + key, value));
    history.replaceState(null, "", url);
    filter(fields.toString());
    page(0);
  }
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
        key={params}
        ref={form}
        className={s.filters + " " + s.eventFilters}
        onSubmit={(e) => {
          e.preventDefault();
          const q = new URLSearchParams();
          new FormData(e.currentTarget).forEach((v, k) => {
            if (String(v).trim()) q.set(k, String(v).trim());
          });
          apply(q);
        }}
        onReset={() => {
          apply(new URLSearchParams());
        }}
      >
        {["map", "server", "matchId", "class"].map((key, i) => (
          <input
            key={key}
            name={key} defaultValue={current.get(key) ?? ""}
            placeholder={["Map name", "Server name", "Match ID", "Class"][i]}
            aria-label={key}
          />
        ))}
        <input
          name="weapon" defaultValue={current.get("weapon") ?? ""}
          aria-label="Weapon"
          placeholder="Weapon"
          list="event-weapons"
        />
        <datalist id="event-weapons">
          {[...new Set(data?.classWeapons.map((p) => p.weapon))].map((w) => (
            <option key={w} value={w} label={weaponLabel(w)} />
          ))}
        </datalist>
        <select name="objective" defaultValue={current.get("objective") ?? ""} aria-label="Objective">
          <option value="">All objectives</option>
          <option value="flag">Flag carrier kills</option>
          <option value="conced">Conced kills</option>
        </select>
        <input
          name="victim" defaultValue={current.get("victim") ?? ""}
          placeholder="Victim name or ID"
          aria-label="Victim name or ID"
        />
        <input
          name="rival" defaultValue={current.get("rival") ?? ""}
          placeholder="Rival Steam or Discord ID"
          aria-label="Rival Steam or Discord ID"
        />
        <label>
          <input type="checkbox" name="official" defaultChecked={current.has("official")} value="1" /> Official classes
          only
        </label>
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
            Logged events · {data.sample.enemyKills ?? "—"} enemy kills ·{" "}
            {data.sample.teamKills ?? "—"} team kills ·{" "}
            {data.sample.flagCarrierKills ?? "—"} flag carrier kills
          </p>
          <small>Older logs can omit team kills. Match scoreboards include recorded totals.</small>
          {new URLSearchParams(params).has("rival") && (
            <p>Showing kills by the selected rival against this player.</p>
          )}
          <div className={s.eventGroups}>
            {data.classWeapons.length > 0 && (
              <details>
                <summary>Weapons by class</summary>
                {data.classWeapons.map((p, i) => (
                  <div className={s.between} key={i}>
                    <button
                      onClick={() =>
                        drill({ weapon: p.weapon, class: p.class })
                      }
                    >
                      {p.class} · {weaponLabel(p.weapon)}
                    </button>
                    <strong>{p.kills}</strong>
                  </div>
                ))}
              </details>
            )}
            {Object.entries({
              "Most frequent victims": data.favoriteVictims.map((p) => [
                p.victimName,
                p.kills,
                () => drill({ victim: p.victimId || p.victimName, rival: "" }),
                p.victimId,
              ]),
              "Biggest rivals": data.biggestRivals.map((p) => [
                p.attackerName,
                p.kills,
                p.attackerId
                  ? () => drill({ rival: p.attackerId!, victim: "" })
                  : null,
                p.attackerId,
              ]),
              "Aliases · kills": data.aliasHistory.map((p) => [
                p.name,
                p.kills,
              ]),
              "Class records · W–L–T": data.classSummary.map((p) => [
                p.class,
                [p.wins, p.losses, p.ties].join("–"),
                () => drill({ class: p.class }),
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
                    {rows.map(([name, v, action, badgeId], i) => (
                      <div key={i} className={s.between}>
                        {typeof action === "function" ? (
                          <button onClick={action}>
                            {String(name || "Unknown")}{typeof badgeId === "string" && <SupporterGem id={badgeId} />}
                          </button>
                        ) : (
                          <span>{String(name || "Unknown")}{typeof badgeId === "string" && <SupporterGem id={badgeId} />}</span>
                        )}
                        <strong>{String(v)}</strong>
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
                className={s.row + " " + s.eventRow}
                key={e.id}
                href={"match.html?id=" + encodeURIComponent(e.matchId)}
              >
                <small>{e.matchId}</small>
                <b>{e.map && <MapImage name={e.map} />}{e.map}</b>
                <span>
                  R{e.round} · {e.eventTimeText}
                </span>
                <span>
                  {e.attacker.name}<SupporterGem id={e.attacker.discord_id} /> · {e.attacker.class || "Unknown class"}
                </span>
                <span>
                  {weaponLabel(e.weapon)} → {e.victim.name || "Unknown"}<SupporterGem id={e.victim.discord_id} />
                </span>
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
