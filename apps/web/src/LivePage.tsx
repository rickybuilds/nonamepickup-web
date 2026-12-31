import { useState } from "react";
import { Radio, Play, ArrowUpRight } from "lucide-react";
import { type Player, usePending, useQueue } from "./feeds";
import { sessions, waiting } from "./liveData";
import { profile, query } from "./players";
import { Gem, useSupporters, Failure, SupporterGem } from "./PlayerUI";
import { report, arena } from "./MatchList";
import { MapImage } from "./Results";
import { classArt } from "./ProfileFrame";
import { Recordings } from "./Recordings";
import s from "./watch.module.css";

type Session = ReturnType<typeof sessions>[number];
const channel = "https://www.twitch.tv/gamewatchparty";
function PlayerName({ p }: { p: Player }) {
  const supporters = useSupporters();
  return p.id ? (
    <a href={profile(p.id)}>
      {p.name} {supporters?.has(p.id) && <Gem />}
    </a>
  ) : (
    <span>{p.name}</span>
  );
}
function elapsed(ts?: number) {
  if (!ts) return "—";
  const sec = Math.max(
    0,
    Math.floor(Date.now() / 1000 - (ts > 1e12 ? ts / 1000 : ts)),
  );
  return sec < 5
    ? "just now"
    : sec < 60
      ? sec + "s ago"
      : sec < 3600
        ? Math.floor(sec / 60) + "m ago"
        : Math.floor(sec / 3600) + "h ago";
}
function Stream({
  game,
  checking,
  offline,
}: {
  game?: Session;
  checking: boolean;
  offline: boolean;
}) {
  const [show, set] = useState(false);
  const url =
    "https://player.twitch.tv/?" +
    new URLSearchParams({
      channel: "gamewatchparty",
      parent: location.hostname,
      autoplay: "true",
      muted: "true",
    });
  return (
    <section>
      <div className={s.stream}>
        {show ? (
          <iframe
            title="GameWatchParty spectator stream"
            src={url}
            allow="autoplay; fullscreen"
            allowFullScreen
          />
        ) : (
          <>
            {game && <MapImage name={game.map} />}
            <div className={s.overlay}>
              <div className={s.eyebrow}>
                <Radio size={17} /> GameWatchParty
              </div>
              <h2>
                {game?.map ||
                  (checking
                    ? "Checking servers…"
                    : offline
                      ? "Live status unavailable"
                      : "Waiting for a pickup")}
              </h2>
              {game && (
                <p>
                  Round {game.state.round ?? "—"} ·{" "}
                  {game.state.timeleft || "Clock unavailable"}
                </p>
              )}
              <button className={s.cta} onClick={() => set(true)}>
                <Play size={17} fill="currentColor" />
                {game ? "Watch broadcast" : "Open Twitch player"}
              </button>
            </div>
          </>
        )}
      </div>
      <div className={s.caption}>
        <span>
          {show ? (
            <button onClick={() => set(false)}>Close player</button>
          ) : (
            "Interactive spectator bot · Commands on Twitch"
          )}
        </span>
        <a href={channel} target="_blank" rel="noreferrer">
          Open Twitch <ArrowUpRight size={15} />
        </a>
      </div>
    </section>
  );
}
function Scoreboard({ game }: { game: Session }) {
  const { state: l, map, id, blue, red, scores } = game;
  const captureId = (name?: string) => {
    const matches = [...blue, ...red].filter(p => name && p.name === name);
    return matches.length === 1 ? matches[0].id : undefined;
  };
  const events = l.events?.length ? l.events : l.lastCap ? [l.lastCap] : [];
  return (
    <section className={s.board}>
      <div className={s.row}>
        <h2>
          <a href={arena(map)}>{map}</a>
        </h2>
        {id && <a href={report(id)}>#{id} ↗</a>}
      </div>
      <p>
        Round {l.round ?? "—"} ·{" "}
        {l.timeleft ? l.timeleft + " left" : "Clock unavailable"} ·{" "}
        {l.liveCaps === 1 ? "1 cap" : (l.liveCaps ?? "—") + " caps"}
      </p>
      <div className={s.teams}>
        {[blue, red].map((team, i) => (
          <div key={i}>
            <h3>
              Team {i + 1}
              <b>{scores[i] ?? "—"}</b>
            </h3>
            {team.length ? (
              team.map((p, k) => {
                const role = p.id && l.playerClasses?.[p.id];
                const portrait = role && classArt(role);
                return (
                  <div className={s.rosterPlayer} key={p.id || k}>
                    {portrait && (
                      <span className={s.classPortrait} title={role}>
                        <img src={portrait} alt={role} />
                      </span>
                    )}
                    <PlayerName p={p} />
                  </div>
                );
              })
            ) : (
              <small>Roster unavailable</small>
            )}
          </div>
        ))}
      </div>
      <h3>Recent captures</h3>
      {events.length ? (
        events.map((e, i) => (
          <div className={s.event} key={i}>
            <div>
              <strong>{e.player || "Unknown player"}<SupporterGem id={captureId(e.player)} /></strong>
              <small>
                {e.teamLabel ||
                  (e.player && e.text?.startsWith(e.player + " ")
                    ? e.text.slice(e.player.length + 1)
                    : e.text) ||
                  "Capture"}
                {e.scoreValue != null ? " · +" + e.scoreValue : ""}
              </small>
            </div>
            <small>{elapsed(e.ts)}</small>
          </div>
        ))
      ) : (
        <p>No captures reported.</p>
      )}
      {l.updated_at && <small>Server update · {elapsed(l.updated_at)}</small>}
    </section>
  );
}
function Queue({ rows, max }: { rows: Player[]; max: number }) {
  const needed = Math.max(0, max - rows.length);
  return (
    <section className={s.queue}>
      <div className={s.row}>
        <h2>Pickup queue</h2>
        <strong>
          {rows.length}
          <span> / {max}</span>
        </strong>
      </div>
      <div className={s.meter} aria-hidden="true">
        {Array.from({ length: max }, (_, i) => (
          <i key={i} data-filled={i < rows.length} />
        ))}
      </div>
      <p>
        {needed ? needed + " more needed to start" : "Ready for team selection"}
      </p>
      <ol>
        {Array.from({ length: Math.max(rows.length, max) }, (_, i) => (
          <li key={i}>
            <span>{String(i + 1).padStart(2, "0")}</span>
            {rows[i] ? <PlayerName p={rows[i]} /> : <small>Open slot</small>}
          </li>
        ))}
      </ol>
    </section>
  );
}
export default function LivePage() {
  const queue = useQueue(1000),
    pending = usePending(10000);
  const matches = pending.isError ? [] : (pending.data ?? []);
  const games = sessions(
    queue.isError ? [] : (queue.data?.liveMatches ?? []),
    matches,
  );
  const [selection, choose] = useState(() => ({
    match: query.get("match") || query.get("matchId") || "",
    server: query.get("server") || "",
  }));
  const selected = selection.match || selection.server;
  const game = selected
    ? games.find((g) => selection.match
        ? g.id?.toLowerCase() === selection.match.toLowerCase()
        : g.key === selection.server)
    : games[0];
  const checking = queue.isPending || pending.isPending;
  const offline = queue.isError || pending.isError;
  const slots = queue.isError ? undefined : queue.data;
  return (
    <main className={s.page}>
      <div className={s.row}>
        <h1>
          Watch <em>live</em>
        </h1>
        <a href="round-playback.html">Recorded pickups →</a>
      </div>
      {(games.length > 1 || (!game && games.length > 0)) && (
        <div className={s.rounds} role="group" aria-label="Active matches">
          {games.map((g, i) => (
            <button
              key={g.key}
              aria-pressed={game === g}
              onClick={() => {
                const key = g.id || g.key;
                choose({ match: g.id || "", server: g.id ? "" : key });
                const url = new URL(location.href);
                url.search = "";
                url.searchParams.set(g.id ? "match" : "server", key);
                history.replaceState(null, "", url);
              }}
            >
              {g.map} · {g.id ? "#" + g.id : "Game " + (i + 1)}
            </button>
          ))}
        </div>
      )}
      {pending.isError && (
        <Failure what="match listings" retry={pending.refetch} />
      )}
      <div className={s.layout} data-idle={(!game && !selected) || undefined}>
        <div>
          {selected && !game && !checking ? (
            <section role="status">
              <h2>{offline ? "Checking match status failed" : "Selected pickup unavailable"}</h2>
              {!offline && selection.match && (
                <p><a href={report(selection.match.toUpperCase())}>Open match report →</a></p>
              )}
              <button
                onClick={() => {
                  choose({ match: "", server: "" });
                  history.replaceState(null, "", "live.html");
                }}
              >
                Show current broadcast
              </button>
            </section>
          ) : (
            <Stream game={game} checking={checking} offline={offline} />
          )}
          {games.length > 1 && (
            <p>
              GameWatchParty runs a single broadcast. Selecting a match changes
              the scoreboard.
            </p>
          )}
          {game && slots && (
            <Queue
              rows={waiting(slots.players, games, matches)}
              max={slots.max}
            />
          )}
        </div>
        <aside>
          {queue.isError && (
            <Failure
              what="the queue and live server feed"
              retry={queue.refetch}
            />
          )}
          {game ? (
            <Scoreboard game={game} />
          ) : slots ? (
            <Queue
              rows={waiting(slots.players, games, matches)}
              max={slots.max}
            />
          ) : (
            checking && <p>Checking queue…</p>
          )}
        </aside>
      </div>
      <Recordings compact />
    </main>
  );
}
