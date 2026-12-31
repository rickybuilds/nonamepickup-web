import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { read, type Match } from "./feeds";
import { Shell, fmt, signed, label } from "./ReportUI";
import { reportPlayerId, type Game as Roster } from "./matchIdentity";
import { SupporterGem, MatchFailure, Failure, useSupporters } from "./PlayerUI";
import { MapImage } from "./Results";
import s from "./analysis.module.css";
type Field = {
  raw: number;
  mean: number;
  stddev: number;
  z_score: number;
  weight: number;
  contribution: number;
};
type Candidate = {
  rank: number;
  player_key: string;
  display_name: string;
  final_score: number;
  display_score: number;
  display_components: Record<string, number>;
  components: Record<string, number>;
  score_breakdown?: {
    base_score: number;
    components: Record<string, { fields: Record<string, Field> }>;
  };
  reasons?: string[];
};
type Game = Match & Roster & {
  mvp_source: string;
  match_mvps: { mvp_player_key?: string; mvp_display_name: string; rounds: number[] }[];
  nn_mvp?: {
    available: boolean;
    reason?: string;
    winner?: Candidate;
    formula_version: string;
    formula: { z_clamp: number; base_score: number };
    players: Candidate[];
  };
};
function Score({ game }: { game: Game }) {
  const [key, select] = useState("");
  const supporters = useSupporters();
  const playerId = reportPlayerId(game);
  const nn = game.nn_mvp;
  const winner = nn?.winner;
  const player = nn?.players.find((p) => p.player_key === key) || winner;
  const official = game.mvp_source === "nn";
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
      {!nn?.available || !winner || !player ? (
        <p role="status">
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
              <h2>{winner.display_name}<SupporterGem id={playerId(winner.player_key)} /></h2>
              <p>{winner.reasons?.join(" · ")}</p>
            </div>
            <div>
              <strong>
                {fmt(winner.display_score)}
                <small> / 100</small>
              </strong>
              Raw {fmt(winner.final_score)}
            </div>
          </div>
          <p>
            Raw score determines rank. Each display category scales from 0 to 25
            within this match, with 12.5 for a fully tied category. Their sum
            gives the display score.
          </p>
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
                    data-active={player.player_key === p.player_key}
                  >
                    <td>{p.rank}</td>
                    <td>
                      <button
                        aria-pressed={player.player_key === p.player_key}
                        onClick={() => select(p.player_key)}
                      >
                        {p.display_name}<SupporterGem id={playerId(p.player_key)} />
                      </button>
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
            Each stat is compared with the match average. Its distance in
            standard deviations is capped at ±{nn.formula.z_clamp} and
            multiplied by its weight. Negative weights reward below-average
            penalties. Totals use unrounded values.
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
                    <table>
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
                    </table>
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
      read<{ match: Game }>("/api/match/" + encodeURIComponent(id), signal),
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
