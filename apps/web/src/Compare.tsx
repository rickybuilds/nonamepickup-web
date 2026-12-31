import { eloBand, rankMedal } from "./playerRanks";
import { MapImage } from "./Results";
import c from "./compare.module.css";
import { useState, type ReactNode } from "react";
import { ArrowLeftRight, ArrowRight, Swords, Users } from "lucide-react";
import {
  type Shared,
  type PlayerData,
  signed,
  type Standing,
  usePlayers,
  useData,
  profile,
  query,
  matches,
  compare,
  date,
} from "./players";

import { SupporterGem, Avatar, Failure, useSupporters } from "./PlayerUI";
import h from "./home.module.css";
import s from "./players.module.css";

function ratingLabel(player: Standing) {
  if (player.hidden) return "Elo private";
  if (player.elo == null) return "Unrated";
  return player.elo + " Elo · Rank " + eloBand(player.elo);
}

function Picker({
  side,
  rank,
  players,
  id,
  other,
  choose,
}: {
  side: string;
  rank?: number;
  players: Standing[];
  id: string;
  other: string;
  choose: (v: string) => void;
}) {
  const [term, set] = useState("");
  const supporters = useSupporters();
  const selected = players.find((p) => p.id === id);
  if (selected) {
    const medal = rankMedal(rank);
    return (
      <div className={c.player}>
        <Avatar person={selected} name={selected.player} />
        <div>
          <a className={c.person} href={profile(id)}>
            {selected.player}<SupporterGem id={id} />
          </a>
          <b>{ratingLabel(selected)}</b>
          <button aria-label={"Change " + side} onClick={() => choose("")}>Change player ▾</button>
        </div>
        {medal && !selected.hidden && <img className={c.medal} src={medal} alt={"Leaderboard #" + rank} />}
      </div>
    );
  }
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
                <span className={c.person}>{p.player}<SupporterGem id={p.id} /></span>
                <small>{ratingLabel(p)}</small>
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
              {p.player}{supporters?.has(p.id) ? " \u{1F48E}" : ""} · {ratingLabel(p)}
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
    <main className={s.page + " " + c.compare}>
      <div className={s.mast + " " + c.banner}>
        <div className={h.wrap}>
          <a className={h.label} href="leaderboard.html">
            ← Leaderboard
          </a>
          <h1>
            Compare <em>players</em>
          </h1>
        {roster.isError ? (
          <Failure retry={roster.refetch} what="players" />
        ) : roster.data ? (
          <div className={c.duel}>
            <Picker
              side="first player" rank={roster.data.ranks.get(a)}
              players={roster.data.all}
              id={a}
              other={b}
              choose={(v) => update(v, b)}
            />
            <button aria-label="Swap players" disabled={a === b} onClick={() => update(b, a)}>
              <ArrowLeftRight size={22} />
            </button>
            <Picker
              side="second player" rank={roster.data.ranks.get(b)}
              players={roster.data.all}
              id={b}
              other={a}
              choose={(v) => update(a, v)}
            />
          </div>
        ) : (
          <p>Loading players…</p>
        )}
        </div>
      </div>
      <div className={h.wrap}>
        {ready && <Career a={a} b={b} />}
        {!ready ? (
          <p>Choose two different players.</p>
        ) : isError ? (
          <Failure retry={refetch} what="shared matches" />
        ) : data && team && vs ? (
          <>

            <div className={c.records}>
              <RecordPanel title="As teammates" total={team.gp}
                labels={["Wins", "Losses", "Ties"]} values={[team.w, team.l, team.t]}>
                {team.w + team.l ? (100 * team.w / (team.w + team.l)).toFixed(1) + "% win rate excluding ties" : "No decided games together"}
              </RecordPanel>
              <RecordPanel title="Head to head" total={vs.gp} duel
                labels={[<PlayerLink key={a} person={data.players.p1} />, "Ties", <PlayerLink key={b} person={data.players.p2} />]}
                values={[vs.p1_w, vs.t, vs.p2_w]}>
                {!vs.gp ? "No matches against each other" : vs.p1_w === vs.p2_w ? "Level on wins" :
                  (vs.p1_w > vs.p2_w ? data.players.p1.name : data.players.p2.name) +
                  " leads by " + Math.abs(vs.p1_w - vs.p2_w) + (Math.abs(vs.p1_w - vs.p2_w) === 1 ? " win" : " wins")}
              </RecordPanel>
            </div>
            <section className={c.panel}>
              <header>
                <h2>Shared matches</h2>
                <div className={s.tabs} role="group" aria-label="Filter shared matches">
                  {Object.entries({ all: "All " + (team.gp + vs.gp), teammate: "Teammates " + team.gp, opponent: "Opponents " + vs.gp }).map(([value, label]) => (
                    <button key={value} aria-pressed={relation === value}
                      onClick={() => { setRelation(value); setOffset(0); }}>{label}</button>
                  ))}
                </div>
              </header>
              {!!data.matches.length && <div className={c.list}>
                <div className={c.match}>
                  <span>Date / ID</span><span>Map</span><span>Matchup</span>
                  <PlayerLink person={data.players.p1} /><span>Blue : Red</span>
                  <PlayerLink person={data.players.p2} /><span>Report</span>
                </div>
                {data.matches.map(m => (
                  <a className={c.match} key={m.id} href={"match.html?id=" + encodeURIComponent(m.id)}>
                    <small>{date(m.created_at)}<b>#{m.id}</b></small>
                    <b><MapImage name={m.map_name} />{m.map_name}</b>
                    <span>{m.relation === "teammate" ? <><Users size={16}/> Teammates</> : <><Swords size={16}/> Opponents</>}</span>
                    <Result game={m} id={a} />
                    <strong>{m.score_blue ?? "—"} : {m.score_red ?? "—"}</strong>
                    <Result game={m} id={b} />
                    <ArrowRight size={18} />
                  </a>
                ))}
              </div>}
              <footer>
                {data.count ? (offset + 1) + "–" + (offset + data.matches.length) + " of " + data.count : "No shared matches"}
                {data.offset !== undefined && data.count > 25 && <>
                  <button disabled={!offset} onClick={() => setOffset(offset - 25)}>Previous</button>
                  <button disabled={offset + 25 >= data.count} onClick={() => setOffset(offset + 25)}>Next</button>
                </>}
                <button onClick={() => update("", "")}>Reset players</button>
              </footer>
            </section>
          </>
        ) : <p>Loading comparison…</p>}
      </div>
    </main>
  );
}

function PlayerLink({ person }: { person: Shared["players"]["p1"] }) {
  return <a className={c.person} href={profile(person.id)}>{person.name}<SupporterGem id={person.id} /></a>;
}

function Result({ game, id }: { game: Shared["matches"][number]; id: string }) {
  const side = game.blueTeam.some(p => p.id === id) ? "BLUE" :
    game.redTeam.some(p => p.id === id) ? "RED" : null;
  const result = game.winner === "TIE" ? "T" :
    !side || !["BLUE", "RED"].includes(game.winner) ? "—" : game.winner === side ? "W" : "L";
  return <b title={side ?? undefined} data-result={result}>{result}</b>;
}

function RecordPanel({ title, total, labels, values, duel, children }: {
  title: string; total: number; labels: ReactNode[]; values: number[];
  duel?: boolean; children: ReactNode;
}) {
  const unknown = total - values.reduce((sum, n) => sum + n, 0);
  return <section className={c.panel} data-duel={duel}>
    <header><h2>{title}</h2><small>{total} {total === 1 ? "match" : "matches"}</small></header>
    <div className={c.numbers}>
      {values.map((n, i) => <div key={i}>{labels[i]} <strong>{n}</strong></div>)}
    </div>
    <div className={c.stack} aria-hidden="true">
      {values.map((n, i) => <span key={i} style={{width: 100 * n / (total || 1) + "%"}} />)}
    </div>
    <p>{children}{unknown > 0 && " · " + unknown + " unconfirmed"}</p>
  </section>;
}

function Career({ a, b }: { a: string; b: string }) {
  const left = useData<PlayerData>("player/" + encodeURIComponent(a) + "/v3");
  const right = useData<PlayerData>("player/" + encodeURIComponent(b) + "/v3");
  if (left.isError || right.isError)
    return <Failure what="career stats" retry={() => { left.refetch(); right.refetch(); }} />;
  if (!left.data || !right.data) return <p>Loading career stats…</p>;
  const stats = [left.data, right.data];
  const rows: [string, (p: PlayerData) => number | null, (n: number) => string][] = [
    ["Games", p => p.ratings.games, String],
    ["Win rate", ({ratings: r}) => r.wins + r.losses ? 100 * r.wins / (r.wins + r.losses) : null, n => n.toFixed(1) + "%"],
    ["MVPs", p => p.hampalyzer.linked ? p.hampalyzer.mvp_games : null, String],
    ["Best streak", p => p.ratings.best_streak, String],
    ["Elo change (up to 20 games)", p => p.ratings.hidden ? null : p.ratings.elo_window.delta, signed],
  ];
  return <section className={c.panel}>
    <header><h2>Career comparison</h2><small>All time</small></header>
    {rows.map(([label, read, format]) => {
      const [x, y] = stats.map(read);
      const scale = label === "Win rate" ? 100 : Math.max(Math.abs(x ?? 0), Math.abs(y ?? 0), 1);
      const bar = (n: number | null) => <span><i data-loss={n != null && n < 0} style={{width: Math.abs(n ?? 0) * 100 / scale + "%"}} /></span>;
      return <div key={label} className={c.metric}>
        <strong>{x == null ? "—" : format(x)}</strong>{bar(x)}
        <b>{label}</b>
        {bar(y)}<strong>{y == null ? "—" : format(y)}</strong>
      </div>;
    })}
  </section>;
}
