import { Fragment, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { read, type Match } from "./feeds";
import { Shell, fmt, signed, label } from "./ReportUI";
import { reportPlayerId, type Game as Roster } from "./matchIdentity";
import { SupporterGem, MatchFailure, Failure, useSupporters } from "./PlayerUI";
import { MapImage } from "./Results";
import type { PreviewGame } from "./classMvp";
import s from "./analysis.module.css";
type Field = {
  raw: number;
  mean: number;
  stddev: number;
  z_score: number;
  weight: number;
  contribution: number;
};
type CombatRound = {
  round: number;
  seconds: number;
  side: string;
  combat: number;
  peers: { key: string; count: number; share: number }[];
  metrics: { actual: number; mean: number; sd: number; z: number; points: number }[];
};
type Candidate = {
  rank: number;
  player_key: string;
  display_name: string;
  final_score: number;
  raw: { kills: number };
  display_score: number;
  display_components: Record<string, number>;
  components: Record<string, number>;
  score_breakdown?: {
    base_score: number;
    components: Record<string, { fields: Record<string, Field>; rounds?: CombatRound[] }>;
  };
  reasons?: string[];
};
type ClassTime = { class_name: string; seconds: number };
type StatIdentity = Pick<Roster["player_stats"][number], "player_key" | "steam_id" | "display_name">;
type Game = Match & Omit<Roster, "player_stats"> & PreviewGame & {
  player_stats: (Roster["player_stats"][number] & { main_class?: string })[];
  class_stats?: (ClassTime & StatIdentity)[];
  mvp_source: string;
  match_mvps: { mvp_player_key?: string; mvp_display_name: string; rounds: number[] }[];
  nn_mvp?: {
    available: boolean;
    reason?: string;
    winner?: Candidate;
    recorded_winner?: Pick<Candidate, "player_key" | "display_name" | "final_score" | "display_score">;
    formula_version: string;
    formula: { z_clamp: number; base_score: number };
    players: Candidate[];
  };
};
function playedClasses(game: Game, key: string) {
  const matches = (p: StatIdentity) => (p.player_key || p.steam_id || p.display_name) === key;
  const names = (times: ClassTime[]) => times
    .filter(t => t.seconds > 0 && t.class_name && !/^(unknown|spectator|unassigned)$/i.test(t.class_name))
    .sort((a, b) => b.seconds - a.seconds)
    .map(t => t.class_name.toLowerCase() === "hwguy" ? "HWGuy" : label(t.class_name.toLowerCase()))
    .join(" / ");
  const rounds = (game.round_player_stats ?? []).filter(matches)
    .sort((a, b) => a.round_num - b.round_num)
    .map(r => ({ round: r.round_num, classes: names(r.class_times ?? []) }));
  if (rounds.some(r => r.classes)) {
    return rounds.map(r => "R" + r.round + " " + (r.classes || "—")).join(" · ");
  }
  const main = game.player_stats.find(matches)?.main_class;
  return names((game.class_stats ?? []).filter(matches)) ||
    (main ? label(main) : "Class unavailable");
}

function Comparison({ players, game }: { players: Candidate[]; game: Game }) {
  const categories = [...new Set(players.flatMap(p => Object.keys(p.components)))];
  return (
    <section id="mvp-compare">
      <h2>Player <em>comparison</em></h2>
      <p>Each stat shows the actual value and its signed contribution to the raw score. Classes are listed by time played in each round.</p>
      <div className={s.scroll + " " + s.mvpCompare} role="region" aria-label="Side-by-side MVP scores" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th scope="col">Match rank</th>
              {players.map(p => <th scope="col" key={p.player_key}>#{p.rank} · {p.display_name}
                <small>{playedClasses(game, p.player_key)}</small>
              </th>)}
            </tr>
          </thead>
          <tbody>
            <tr className={s.mvpTotal}><th scope="row">Raw score</th>
              {players.map(p => <td key={p.player_key}>{fmt(p.final_score)}</td>)}
            </tr>
            <tr><th scope="row">Display / 100</th>
              {players.map(p => <td key={p.player_key}>{fmt(p.display_score)}</td>)}
            </tr>
            {game.nn_mvp?.formula_version === "nn-mvp-v3" && game.rounds?.map(r => <tr key={r.round_num}>
              <th scope="row">R{r.round_num} combat<small>Class benchmark</small></th>
              {players.map(p => {
                const detail = p.score_breakdown?.components.combat?.rounds?.find(d => d.round === r.round_num);
                return <td key={p.player_key}>{detail && <>
                  <strong>{signed(detail.combat)}</strong>
                  <small>{detail.peers.some(t => !t.key.includes("/")) ? "Side fallback" : "vs. class average"}</small>
                  {["Kills", "Damage", "K/D"].map((stat,i) => {
                    const { actual, mean } = detail.metrics[i];
                    return <small key={stat}>{stat}{i < 2 ? "/15m" : ""} · {fmt(actual)} vs. {fmt(mean)}</small>;
                  })}
                </>}</td>;
              })}
            </tr>)}
            {categories.map(name => {
              const fields = [...new Set(players.flatMap(p =>
                Object.keys(p.score_breakdown?.components[name]?.fields ?? {})))];
              return (
                <Fragment key={name}>
                  <tr className={s.mvpTotal}>
                    <th scope="row">{label(name)}<small>{name === "penalty" ? "Discipline" : "Display"} / 25</small></th>
                    {players.map(p => <td key={p.player_key}>
                      {p.components[name] == null ? "—" : signed(p.components[name])}
                      <small>{fmt(p.display_components[name === "penalty" ? "discipline" : name])} / 25</small>
                    </td>)}
                  </tr>
                  {fields.map(field => (
                    <tr key={field}>
                      <th scope="row">{label(field)}</th>
                      {players.map(p => {
                        const f = p.score_breakdown?.components[name]?.fields[field];
                        return <td key={p.player_key}>{f ? <>
                          {fmt(f.raw)} <span data-tone={Math.sign(f.contribution)}>{signed(f.contribution)} pts</span>
                        </> : "—"}</td>;
                      })}
                    </tr>
                  ))}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Score({ game }: { game: Game }) {
  const [key, select] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  function toggle(key: string) {
    setPicked(keys => keys.includes(key) ? keys.filter(k => k !== key)
      : keys.length < 4 ? [...keys, key] : keys);
  }
  const supporters = useSupporters();
  const playerId = reportPlayerId(game);
  const nn = game.nn_mvp;
  const compared = nn?.players.filter(p => picked.includes(p.player_key)) ?? [];
  const winner = nn?.winner;
  const player = nn?.players.find((p) => p.player_key === key) || winner;
  const official = game.mvp_source === "nn";
  const adjusted = nn?.formula_version === "nn-mvp-v3";
  const award = (official && nn?.recorded_winner) || winner;
  return (
    <>
      <div className={s.row}>
        <h2>
          {game.map_name} · {fmt(game.score_blue)} / {fmt(game.score_red)}
        </h2>
        <a href={"match.html?id=" + encodeURIComponent(game.id)}>
          Match #{game.id} →
        </a>
      </div>
      {!official && (
        <p>
          Hampalyzer awards ·{" "}
          {game.match_mvps.length ? game.match_mvps.map((m, i) => (
            <span key={i}>
              {i > 0 && " · "}{m.mvp_display_name}<SupporterGem id={playerId(m.mvp_player_key, m.mvp_display_name)} /> (R{m.rounds.join(", R")})
            </span>
          )) : "No awards recorded"}
        </p>
      )}
      {!nn?.available || !winner || !player || !award ? (
        <p role="status">
          {official && nn?.recorded_winner && <>Recorded MVP · {nn.recorded_winner.display_name}. </>}
          No NoName score available. {nn?.reason?.replaceAll("_", " ")}
        </p>
      ) : (
        <>
          <div className={s.winner}>
            <div>
              <b>
                {official ? "NoName MVP" : "NoName comparison only"} ·{" "}
                {nn.formula_version}
              </b>
              <h2>{award.display_name}<SupporterGem id={playerId(award.player_key)} /></h2>
              <p>{award.player_key === winner.player_key && award.final_score === winner.final_score
                ? winner.reasons?.join(" · ") : "Recorded award. The replay below differs from the saved result."}</p>
            </div>
            <div>
              <strong>
                {fmt(award.display_score)}
                <small> / 100</small>
              </strong>
              Raw {fmt(award.final_score)}
            </div>
          </div>
          <p>
            Raw score determines rank. Each display category scales from 0 to 25
            within this match, with 12.5 for a fully tied category. Their sum
            gives the display score.
          </p>
          {adjusted ? (
            <p><strong>Official · 100% class-adjusted combat.</strong> Each round uses historical class and side benchmarks.
              The offense adjustment limits bonuses for rare kills. Objective, impact and penalty points still use the match average.</p>
          ) : <p><strong>Historical MVP · Previous scoring formula</strong></p>}
          <div className={s.row}>
            <h2>Compare players</h2>
            <div className={s.mvpActions}>
              <span role="status">{picked.length} / 4 selected</span>
              {picked.length >= 2 && <button onClick={() => document.getElementById("mvp-compare")?.scrollIntoView()}>View comparison ↓</button>}
              {picked.length > 0 && <button onClick={() => setPicked([])}>Clear selection</button>}
            </div>
          </div>
          <p>Select two to four rows to compare players. Select a row again to remove it.</p>
          <div
            className={s.scroll}
            tabIndex={0}
            role="region"
            aria-label="Match MVP standings"
          >
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Player</th>
                  <th>Raw</th>
                  <th>Display</th>
                  {Object.keys(winner.display_components).map((k) => (
                    <th key={k}>{label(k)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {nn.players.map((p) => (
                  <tr
                    key={p.player_key}
                    className={s.mvpCandidate}
                    data-active={picked.includes(p.player_key)}
                    onClick={() => toggle(p.player_key)}
                  >
                    <td>{p.rank}</td>
                    <td>
                      <input type="checkbox" className={s.mvpPick}
                        aria-label={"Compare " + p.display_name}
                        checked={picked.includes(p.player_key)}
                        disabled={picked.length >= 4 && !picked.includes(p.player_key)}
                        onClick={event => event.stopPropagation()}
                        onChange={() => toggle(p.player_key)}
                      />
                      <strong>
                        {p.display_name}<SupporterGem id={playerId(p.player_key)} />
                      </strong>
                      <small className={s.mvpClasses}>{playedClasses(game, p.player_key)}</small>
                    </td>
                    <td>{fmt(p.final_score)}</td>
                    <td>{fmt(p.display_score)}</td>
                    {Object.keys(winner.display_components).map((k) => (
                      <td key={k}>{fmt(p.display_components[k])}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {compared.length >= 2 && <Comparison players={compared} game={game} />}
          <div className={s.row}>
            <h2>Raw score</h2>
            <select
              aria-label="Inspect player"
              value={player.player_key}
              onChange={(e) => select(e.target.value)}
            >
              {nn.players.map((p) => (
                <option value={p.player_key} key={p.player_key}>
                  {p.display_name}{supporters?.has(playerId(p.player_key) || "") ? " \u{1F48E}" : ""}
                </option>
              ))}
            </select>
          </div>
          <div className={s.formula}>
            <span>
              Base <b>{fmt(nn.formula.base_score)}</b>
            </span>
            {Object.entries(player.components).map(([name, n]) => (
              <span key={name}>
                {label(name)} <b data-tone={Math.sign(n)}>{signed(n)}</b>
              </span>
            ))}
            <span>
              Total <b>{fmt(player.final_score)}</b>
            </span>
          </div>
          <p>
            {adjusted ? "Round combat scores are weighted by duration. Other stats use the match average." : "Each stat is compared with the match average."} Distance in
            standard deviations is capped at ±{nn.formula.z_clamp} and
            multiplied by its weight. Negative weights reward below-average
            penalties. Displayed numbers are rounded.
          </p>
          {player.score_breakdown ? (
            Object.entries(player.score_breakdown.components).map(
              ([name, component]) => (
                <section key={name}>
                  <h3>
                    {label(name)} · {signed(player.components[name])}
                  </h3>
                  <div
                    className={s.scroll}
                    tabIndex={0}
                    role="region"
                    aria-label={name}
                  >
                    {component.rounds ? <table>
                      <thead><tr><th>Round</th><th>Stat</th><th>Actual</th><th>Mean</th><th>Std. dev.</th><th>Z</th><th>Round points</th></tr></thead>
                      <tbody>{component.rounds.map(r => (
                        <Fragment key={r.round}>
                          {r.metrics.map((metric, i) => (
                            <tr key={i}>
                              <td>R{r.round} · {r.side === "D" ? "Defense" : "Offense"}
                                {i === 0 && <small>{r.peers.map(t => (t.key.includes("/") ? t.key : "Side only") + " (" + t.count + ")").join(" + ")}</small>}
                              </td>
                              <td>{["Kills / 15 min", "Damage / 15 min", "K/D"][i]}</td>
                              <td>{fmt(metric.actual)}</td><td>{fmt(metric.mean)}</td><td>{fmt(metric.sd)}</td>
                              <td>{fmt(metric.z)}</td><td data-tone={Math.sign(metric.points)}>{signed(metric.points)}</td>
                            </tr>
                          ))}
                          <tr className={s.mvpTotal}><td colSpan={6}>R{r.round} · {fmt(r.seconds)} seconds</td><td>{signed(r.combat)}</td></tr>
                        </Fragment>
                      ))}</tbody>
                    </table> : <table>
                      <thead>
                        <tr>
                          <th>Stat</th>
                          <th>Actual</th>
                          <th>Mean</th>
                          <th>Std. dev.</th>
                          <th>Z</th>
                          <th>Weight</th>
                          <th>Points</th>
                        </tr>
                      </thead>
                      <tbody>
                        {Object.entries(component.fields).map(([field, f]) => (
                          <tr key={field}>
                            <td>{label(field)}</td>
                            <td>{fmt(f.raw)}</td>
                            <td>{fmt(f.mean)}</td>
                            <td>{fmt(f.stddev)}</td>
                            <td>{fmt(f.z_score)}</td>
                            <td>{fmt(f.weight)}</td>
                            <td data-tone={Math.sign(f.contribution)}>
                              {signed(f.contribution)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>}
                  </div>
                </section>
              ),
            )
          ) : (
            <p>Field details unavailable for this player.</p>
          )}
        </>
      )}
    </>
  );
}
function Result({ id }: { id: string }) {
  const { data, isError, refetch } = useQuery({
    queryKey: ["award", id],
    queryFn: ({ signal }) =>
      read<{ match: Game }>("/api/match/" + encodeURIComponent(id) + "/preview", signal),
    retry: false,
  });
  return data?.match ? (
    <Score key={id} game={data.match} />
  ) : isError ? (
    <MatchFailure retry={refetch} />
  ) : (
    <p role="status">Loading scores…</p>
  );
}
type Pickup = { id: string; map: string; createdAt: number };

function selectedId() {
  return new URLSearchParams(location.search).get("id")?.trim() || "";
}

const pickupDate = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium", timeStyle: "short",
});

export default function Breakdown() {
  const [id, setId] = useState(selectedId);
  useEffect(() => {
    const restore = () => setId(selectedId());
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  const { data, isError, refetch } = useQuery({
    queryKey: ["recentAwards"],
    queryFn: ({ signal }) =>
      read<{ data: { matches: Pickup[] } }>("/api/defense-iq/options", signal),
  });
  const matches = data?.data.matches ?? [];
  const current = id || matches[0]?.id;
  function choose(next: string) {
    if (!next || next === current) return;
    const url = new URL(location.href);
    url.searchParams.set("id", next);
    history.pushState(null, "", url);
    setId(next);
  }
  return (
    <Shell view="mvp">
      <form
        className={s.controls}
        action="mvp-breakdown.html"
        onSubmit={(e) => {
          e.preventDefault();
          const input = e.currentTarget.elements.namedItem(
            "id",
          ) as HTMLInputElement;
          input.value = input.value.trim().replace(/^#/, "").toUpperCase();
          choose(input.value);
        }}
      >
        <label className={s.pickupPicker}>
          Recent completed pickup
          <select
            disabled={!matches.length}
            value={matches.some(m => m.id === current) ? current : ""}
            onChange={event => choose(event.target.value)}
          >
            <option value="" disabled>
              {isError ? "Recent matches unavailable" : !data ? "Loading matches..." :
                matches.length ? "Choose a recent match" : "No recent matches"}
            </option>
            {matches.map((match, i) => (
              <option key={match.id} value={match.id}>
                {i === 0 && "Latest · "}{match.map || "Unknown map"} &middot; #{match.id} &middot; {pickupDate.format(match.createdAt * 1000)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Or enter a match ID
          <input
            key={id}
            name="id"
            defaultValue={id}
            required
            placeholder="e.g. PKZCKG"
            maxLength={60}
          />
        </label>
        <button>Show breakdown</button>
      </form>
      {matches.length > 0 && <div className={s.recent}>
        Recent{" "}
        {matches.slice(0, 5).map((m) => (
          <a
            key={m.id}
            aria-current={current === m.id ? "page" : undefined}
            href={"mvp-breakdown.html?id=" + encodeURIComponent(m.id)}
          >
            <MapImage name={m.map} />
            <span>{m.map}<small>{m.id}</small></span>
          </a>
        ))}
      </div>}
      {isError && <Failure what="recent matches" retry={refetch} />}
      {current ? (
        <Result id={current} />
      ) : data ? (
        <p>No recent games.</p>
      ) : (
        !isError && <p>Loading recent games…</p>
      )}
    </Shell>
  );
}
