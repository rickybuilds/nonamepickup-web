import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { bindings, type Game } from "./Dashboard";
import { read } from "./feeds";
import { query } from "./players";
import { report } from "./MatchList";
import { MatchFailure, Failure } from "./PlayerUI";
import { Recordings, FindRecording, useRounds, playback } from "./Recordings";
import s from "./watch.module.css";

type Recording = Game & { id: string; map_name: string };
function Viewer({ game, round }: { game: Recording; round: number }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = host.current!;
    const viewer = window.matchDashboard.replay(
      root,
      game,
      round,
      bindings(game, () => undefined),
    );
    return () => {
      viewer.destroy();
      root.replaceChildren();
    };
  }, [game, round]);
  return (
    <div id="match-analytics">
      <section className="analytics-panel analytics-wide map-vision-panel">
        <div ref={host} data-map-vision-player="" />
      </section>
    </div>
  );
}
function Selected({ id }: { id: string }) {
  const requested = Number(query.get("round"));
  const { playable, loading, error, retry, unmapped } = useRounds(id);
  const detail = useQuery({
    queryKey: ["recorded-game", id],
    queryFn: async ({ signal }) =>
      (
        await read<{ match: Recording }>(
          "/api/match/" + encodeURIComponent(id),
          signal,
        )
      ).match,
    staleTime: Infinity,
  });
  const selected = requested || playable[0];
  const game = detail.data;
  return (
    <>
      <div className={s.row}>
        <div>
          <a href="round-playback.html">← Recorded pickups</a>
          <h1>{game?.map_name || "Round playback"}</h1>
        </div>
        <div className={s.rounds}>
          {playable.map((n) => (
            <a
              key={n}
              href={playback(id, n)}
              aria-current={selected === n ? "page" : undefined}
            >
              Round {n}
            </a>
          ))}
          <a href={report(id)}>Match #{id} →</a>
        </div>
      </div>
      {detail.isError ? (
        <MatchFailure retry={detail.refetch} />
      ) : error && !playable.includes(selected) ? (
        <Failure what="recording availability" retry={retry} />
      ) : !game || loading ? (
        <p role="status">Finding recorded rounds…</p>
      ) : playable.includes(selected) ? (
        <Viewer game={game} round={selected} />
      ) : (
        <p role="status">
          {unmapped
            ? "This map has no playback overview."
            : requested
              ? "This round is unavailable."
              : "No recorded rounds are available for this match."}{" "}
          <button onClick={() => location.reload()}>Check again</button>
        </p>
      )}
      <FindRecording id={id} />
    </>
  );
}
export default function Playback() {
  const id = (
    query.get("match") ||
    query.get("matchId") ||
    query.get("id") ||
    ""
  )
    .trim()
    .replace(/^#/, "");
  return (
    <main className={s.page + " " + s.cinema}>
      {id && /^[a-z0-9_-]{1,64}$/i.test(id) ? (
        <Selected id={id} />
      ) : (
        <>
          <div className={s.row}>
            <h1>
              Recorded <em>pickups</em>
            </h1>
            <FindRecording />
          </div>
          {id && <p role="alert">Enter a valid match ID.</p>}
          <p>
            Choose a round to follow players, review captures and explore
            movement on the map.
          </p>
          <Recordings />
        </>
      )}
    </main>
  );
}
