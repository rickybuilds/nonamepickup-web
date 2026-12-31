import { useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import {
  type Shared,
  type Standing,
  usePlayers,
  useData,
  profile,
  query,
  matches,
  compare,
  date,
} from "./players";

import { SupporterGem, Name, Failure, useSupporters } from "./PlayerUI";
import h from "./home.module.css";
import s from "./players.module.css";

function Picker({
  side,
  players,
  id,
  other,
  choose,
}: {
  side: string;
  players: Standing[];
  id: string;
  other: string;
  choose: (v: string) => void;
}) {
  const [term, set] = useState("");
  const supporters = useSupporters();
  const selected = players.find((p) => p.id === id);
  if (selected)
    return (
      <div className={s.picked}>
        <div>
          <Name person={selected} support={supporters?.has(selected.id)} />
          <small>
            {selected.hidden || selected.elo == null
              ? "Elo private"
              : selected.elo + " Elo"}{" "}
            · {selected.games} {selected.games === 1 ? "game" : "games"}
          </small>
        </div>
        <button aria-label={"Change " + side} onClick={() => choose("")}>
          Change
        </button>
      </div>
    );
  const choices = players.filter((p) => p.id !== other && matches(p, term));
  return (
    <div className={s.picker}>
      <input
        type="search"
        aria-label={"Search " + side}
        placeholder={"Search " + side}
        value={term}
        onChange={(e) => set(e.target.value)}
      />
      {term.trim() ? (
        <div className={s.choices}>
          {choices.length ? (
            choices.slice(0, 8).map((p) => (
              <button
                key={p.id}
                onClick={() => {
                  set("");
                  choose(p.id);
                }}
              >
                <span>{p.player}<SupporterGem id={p.id} /></span>
                <small>{p.id.slice(-5)}</small>
              </button>
            ))
          ) : (
            <p>No matches.</p>
          )}
        </div>
      ) : (
        <select
          aria-label={"Choose " + side}
          value=""
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">Browse players</option>
          {choices.map((p) => (
            <option key={p.id} value={p.id}>
              {p.player}{supporters?.has(p.id) ? " \u{1F48E}" : ""} · {p.id.slice(-5)}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
export default function Compare() {
  const roster = usePlayers();
  const [a, setA] = useState(query.get("p1") ?? ""),
    [b, setB] = useState(query.get("p2") ?? "");
  const [offset, setOffset] = useState(0);
  const [relation, setRelation] = useState("all");
  const ready = !!a && !!b && a !== b;
  const { data, isError, refetch } = useData<Shared & {offset?: number}>(
    "compare?" + new URLSearchParams({ p1: a, p2: b, relation, offset: String(offset) }),
    ready,
  );
  function update(x: string, y: string) {
    setOffset(0);
    if (!x || !y) setRelation("all");
    setA(x);
    setB(y);
    history.replaceState(null, "", compare(x, y));
  }
  const team = data?.stats.teammate,
    vs = data?.stats.opponent;
  return (
    <main className={s.page}>
      <div className={s.mast}>
        <div className={h.wrap}>
          <a className={h.label} href="leaderboard.html">
            ← Leaderboard
          </a>
          <h1>
            Compare <em>players</em>
          </h1>
        </div>
      </div>
      <div className={h.wrap}>
        {roster.isError ? (
          <Failure retry={roster.refetch} what="players" />
        ) : roster.data ? (
          <div className={s.duel}>
            <Picker
              side="first player"
              players={roster.data.all}
              id={a}
              other={b}
              choose={(v) => update(v, b)}
            />
            <button aria-label="Swap players" disabled={a === b} onClick={() => update(b, a)}>
              <ArrowLeftRight size={22} />
            </button>
            <Picker
              side="second player"
              players={roster.data.all}
              id={b}
              other={a}
              choose={(v) => update(a, v)}
            />
          </div>
        ) : (
          <p>Loading players…</p>
        )}
        {!ready ? (
          <p>Choose two different players.</p>
        ) : isError ? (
          <Failure retry={refetch} what="shared matches" />
        ) : data && team && vs ? (
          <>
            <div className={s.split}>
              <section>
                <h2>As teammates</h2>
                <p>
                  {team.gp} {team.gp === 1 ? "match" : "matches"} ·{" "}
                  {team.w + team.l ? team.win_pct + "% of decided games won" : "No decisions"}
                </p>
                <div className={s.figures}>
                  <span>{team.w} {team.w === 1 ? "win" : "wins"}</span>
                  <span>{team.l} {team.l === 1 ? "loss" : "losses"}</span>
                  <span>{team.t} {team.t === 1 ? "tie" : "ties"}</span>
                </div>
              </section>
              <section>
                <h2>Head to head</h2>
                <p>
                  {vs.gp} {vs.gp === 1 ? "match" : "matches"} · {vs.t}{" "}
                  {vs.t === 1 ? "tie" : "ties"}
                </p>
                {[data.players.p1, data.players.p2].map((p, i) => (
                  <a className={s.bar} key={p.id} href={profile(p.id)}>
                    <b>{p.name}<SupporterGem id={p.id} /></b>
                    <meter
                      min={0}
                      max={vs.p1_w + vs.p2_w || 1}
                      value={i ? vs.p2_w : vs.p1_w}
                    />
                    <strong>
                      {i ? vs.p2_w : vs.p1_w}{" "}
                      {(i ? vs.p2_w : vs.p1_w) === 1 ? "win" : "wins"}{" "}
                      {vs.p1_w + vs.p2_w > 0 && (
                        <small>
                          {i ? vs.p2_win_pct : vs.p1_win_pct}% decided
                        </small>
                      )}
                    </strong>
                  </a>
                ))}
              </section>
            </div>
            <h2>Shared matches</h2>
            <div className={s.tabs} role="group" aria-label="Filter shared matches">
              {Object.entries({ all: "All", teammate: "Teammates", opponent: "Opponents" }).map(([value, label]) => (
                <button
                  key={value}
                  aria-pressed={relation === value}
                  onClick={() => {
                    setRelation(value);
                    setOffset(0);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <p>
              {data.count ? (offset + 1) + "–" + (offset + data.matches.length) + " of " + data.count : "No shared matches"}
              {data.offset !== undefined && data.count > 25 && <>
                {" "}<button disabled={!offset} onClick={() => setOffset(offset - 25)}>Previous</button>
                {" "}<button disabled={offset + 25 >= data.count} onClick={() => setOffset(offset + 25)}>Next</button>
              </>}
              {" "}<button onClick={() => update("", "")}>Reset players</button>
            </p>
            {data.matches.map((m) => (
              <a
                className={s.row}
                key={m.id}
                href={"match.html?id=" + encodeURIComponent(m.id)}
              >
                <small>{date(m.created_at)}</small>
                <b>{m.map_name}</b>
                <span>{m.relation}</span>
                <span>{m.result}</span>
                <strong>
                  <span className={s.blue}>{m.score_blue ?? "—"}</span> :{" "}
                  <span className={s.red}>{m.score_red ?? "—"}</span>
                </strong>
              </a>
            ))}
          </>
        ) : (
          <p>Loading comparison…</p>
        )}
      </div>
    </main>
  );
}
