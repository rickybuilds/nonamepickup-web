import "../../../assets/css/steals.css";
import "../../../assets/js/steals.js";
import { createElement, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, ArrowUpRight } from "lucide-react";
import { canPost, read, type Player } from "./feeds";
import { profile } from "./players";
import { Failure, Gem, useSupporters } from "./PlayerUI";
import botch from "../../../assets/images/botch.webp";
import s from "./club.module.css";

type Tag = { message: string; created_at: number };
const tagUrl = "/api/coolest-dude/tags";
function Honors() {
  const client = useQueryClient();
  const tags = useQuery({
    queryKey: ["tags"],
    queryFn: async ({ signal }) =>
      (await read<{ data: Tag[] }>(tagUrl + "?limit=100", signal)).data,
  });
  const [message, write] = useState(""),
    [feedback, say] = useState(""),
    [busy, setBusy] = useState(false);
  async function post() {
    if (!canPost) return;
    if (!message.trim() || busy) return;
    setBusy(true);
    say("Posting…");
    try {
      const res = await fetch(tagUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: message.trim() }),
      });
      if (res.status === 429)
        return say("Please wait about 30 minutes between tags.");
      if (res.status === 422)
        return say("Please try a different message. Keep it friendly.");
      const body = await res.json();
      if (!res.ok || !body.ok || !body.data) throw Error();
      await client.cancelQueries({ queryKey: ["tags"] });
      client.setQueryData<Tag[]>(["tags"], (old) =>
        [body.data, ...(old ?? [])].slice(0, 100),
      );
      write("");
      say("Your tag is on the wall.");
    } catch {
      say("Couldn’t confirm your post. Check the wall before retrying.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className={s.page}>
      <div className={s.honors}>
        <section>
          <h1>Coolest dude in the pick-up chan</h1>
          <a className={s.portrait} href={profile("596225454721990676")}>
            <img src={botch} width={680} height={1515} alt="Botch" />
            <span>
              Botch <ArrowUpRight aria-hidden size={38} />
            </span>
          </a>
        </section>
        <section>
          {canPost ? (
            <>
              <h2>Leave a tag for Botch</h2>
              <form
                className={s.write}
                onSubmit={(e) => {
                  e.preventDefault();
                  void post();
                }}
              >
                <textarea
                  aria-label="Public tag for Botch"
                  placeholder="Share a favorite memory or a kind word…"
                  value={message}
                  onChange={(e) => write(e.target.value)}
                  maxLength={120}
                  required
                  disabled={busy}
                />
                <div className={s.row}>
                  <small>Public · {message.length} / 120</small>
                  <button disabled={busy || !message.trim()}>Post tag</button>
                </div>
                <div role="status">{feedback}</div>
              </form>
            </>
          ) : (
            <p>Preview &middot; The community wall is read-only.</p>
          )}
          <div className={s.row}>
            <h2>Community wall</h2>
            {tags.data && (
              <span>
                {tags.data.length} {tags.data.length === 1 ? "tag" : "tags"}
              </span>
            )}
          </div>
          {tags.isError ? (
            <Failure what="community tags" retry={tags.refetch} />
          ) : !tags.data ? (
            <p>Loading tags…</p>
          ) : !tags.data.length ? (
            <p>Be the first to leave a tag.</p>
          ) : (
            tags.data.map((tag, i) => (
              <article className={s.tag} key={i}>
                <p>{tag.message}</p>
                <time>
                  {new Date(Number(tag.created_at)).toLocaleString(undefined, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </time>
              </article>
            ))
          )}
        </section>
      </div>
    </main>
  );
}
type Ranked = Player & { rank: number; kicks: number; last_kicked_at?: string };
type Vote = {
  timestamp_ms?: number;
  timestamp: string;
  players: Player[];
  reason: string;
};
type History = {
  leaderboard: Ranked[];
  events: Vote[];
  generated_at: number;
  summary: {
    missed_votes: number;
    kick_events: number;
    unique_players: number;
  };
};
function stamp(event: Vote) {
  return Number(event.timestamp_ms) || Date.parse(event.timestamp);
}
function Votes() {
  const [tab, select] = useState("Kicked");
  return (
    <main className={s.page}>
      <h1>Kicks, Steals &amp; <em>Jail Time</em></h1>
      <div className="vote-tabs" role="group" aria-label="Community statistics">
        {["Kicked", "Steals", "Jail Time"].map(label => (
          <button key={label} aria-pressed={tab === label} onClick={() => select(label)}>{label}</button>
        ))}
      </div>
      {tab === "Steals" && createElement("steals-board")}
      {tab === "Jail Time" && <JailTime />}
      <Kicked hidden={tab !== "Kicked"} />
    </main>
  );
}

type JailRow = Player & { period: string; seconds: number; longest: number; stays: number };

function served(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  if (!minutes) return seconds + "s";
  if (minutes < 60) return minutes + "m";
  return Math.floor(minutes / 60).toLocaleString() + "h " + minutes % 60 + "m";
}

function JailTime() {
  const [period, choose] = useState("all");
  const [query, search] = useState("");
  const gems = useSupporters();
  const { data, isError, refetch } = useQuery({
    queryKey: ["jail-times"],
    queryFn: ({ signal }) => read<{ leaderboard: JailRow[] }>("/api/jail-times", signal),
    refetchInterval: 60000,
  });
  if (isError) return <Failure what="jail time" retry={refetch} />;
  if (!data) return <p>Loading jail time…</p>;
  const rows = data.leaderboard.filter(p => p.period === period);
  const leaders = rows.map((p, i) => ({ ...p, rank: i + 1 })).filter(p =>
    (p.name + " " + p.id).toLowerCase().includes(query.trim().toLowerCase()));
  const max = rows[0]?.seconds || 1;
  return (
    <section>
      <div className={s.row}>
        <h2>Time served</h2>
        <div className="vote-tabs" role="group" aria-label="Jail time period">
          <button aria-pressed={period === "all"} onClick={() => choose("all")}>All time</button>
          <button aria-pressed={period === "2026"} onClick={() => choose("2026")}>2026</button>
        </div>
      </div>
      <p>Ranked by recorded time in Discord jail. Only stays with a recorded release or departure count.</p>
      <div className={s.stats}>
        <div><b>{served(rows.reduce((n, p) => n + p.seconds, 0))}</b>Total time served</div>
        <div><b>{rows.reduce((n, p) => n + p.stays, 0).toLocaleString()}</b>Completed stays</div>
        <div><b>{rows.length}</b>Players</div>
        <div><b>{served(rows.reduce((n, p) => Math.max(n, p.longest), 0))}</b>Longest stay</div>
      </div>
      <label className={s.search}>
        <Search size={19} />
        <input type="search" aria-label="Filter jail time rankings" placeholder="Find a player by name or Discord ID"
          value={query} onChange={e => search(e.target.value)} />
      </label>
      {leaders.map(p => (
        <a key={p.id} className={s.bar + " " + s.jailBar} href={profile(p.id)}>
          <small>#{p.rank}</small>
          <span>{p.name} {gems?.has(p.id) && <Gem />}
            <small>{p.stays} {p.stays === 1 ? "stay" : "stays"} · Longest {served(p.longest)}</small>
          </span>
          <i><span style={{ width: (p.seconds / max) * 100 + "%" }} /></i>
          <strong>{served(p.seconds)}</strong>
        </a>
      ))}
      {!leaders.length && <p>{rows.length ? "No matching players." : "No completed stays recorded."}</p>}
    </section>
  );
}

function Kicked({ hidden }: { hidden: boolean }) {
  const { data, isError, refetch } = useQuery({
    queryKey: ["missed-votes"],
    queryFn: ({ signal }) => read<History>("/api/kicked", signal),
  });
  const gems = useSupporters(),
    [query, search] = useState(""),
    [limit, more] = useState(20),
    [expanded, toggle] = useState(false);
  const match = (p: Player) =>
    (p.name + " " + p.id).toLowerCase().includes(query.trim().toLowerCase());
  const events = data?.events.filter((e) => e.players.some(match)) ?? [],
    leaders = data?.leaderboard.filter(match) ?? [];
  const first = data?.events.reduce(
    (min, e) => (Number.isFinite(stamp(e)) ? Math.min(min, stamp(e)) : min),
    Infinity,
  );
  const max = data?.leaderboard[0]?.kicks || 1;
  function name(p: Player) {
    return (
      <>
        {p.name} {gems?.has(p.id) && <Gem />}
      </>
    );
  }
  return (
    <div hidden={hidden}>
      <div className={s.row}>
        <div>
          <p>Players removed from the queue after missing a vote.</p>
        </div>
        {data && (
          <small>Updated {new Date(data.generated_at).toLocaleString()}</small>
        )}
      </div>
      {isError ? (
        <Failure what="vote history" retry={refetch} />
      ) : !data ? (
        <p>Loading history…</p>
      ) : (
        <>
          <div className={s.stats}>
            {[
              [data.summary.missed_votes, "Missed votes"],
              [data.summary.kick_events, "Kick events"],
              [data.summary.unique_players, "Players"],
            ].map(([n, label]) => (
              <div key={label}>
                <b>{n.toLocaleString()}</b>
                {label}
              </div>
            ))}
            <div>
              <b>{data.leaderboard[0] ? name(data.leaderboard[0]) : "—"}</b>Most missed ·{" "}
              {data.leaderboard[0]?.kicks ?? 0}
            </div>
          </div>
          <label className={s.search}>
            <Search size={19} />
            <input
              type="search"
              aria-label="Filter rankings and history"
              placeholder="Find a player by name or Discord ID"
              value={query}
              onChange={(e) => {
                search(e.target.value);
                more(20);
              }}
            />
          </label>
          <div className={s.columns}>
            <section>
              <div className={s.row}>
                <h2>Missed vote rankings</h2>
                <small>{leaders.length} players</small>
              </div>
              {first && Number.isFinite(first) && (
                <p>Since {new Date(first).toLocaleDateString()}</p>
              )}
              {leaders.slice(0, expanded ? undefined : 12).map((p) => (
                <a key={p.id} className={s.bar} href={profile(p.id)}>
                  <small>#{p.rank}</small>
                  <span>
                    {name(p)}
                    <small title={p.last_kicked_at}>
                      Last missed · {p.last_kicked_at?.split(",")[0] || "—"}
                    </small>
                  </span>
                  <i>
                    <span style={{ width: (p.kicks / max) * 100 + "%" }} />
                  </i>
                  <strong>{p.kicks.toLocaleString()}</strong>
                </a>
              ))}
              {!leaders.length && <p>No matching players.</p>}
              {leaders.length > 12 && (
                <button className={s.more} onClick={() => toggle(!expanded)}>
                  {expanded
                    ? "Show top 12"
                    : "Show all " + leaders.length + " players"}
                </button>
              )}
            </section>
            <section>
              <div className={s.row}>
                <h2>Kick history</h2>
                <small>{events.length.toLocaleString()} events</small>
              </div>
              {events.slice(0, limit).map((e, i) => (
                <article className={s.event} key={i}>
                  <div className={s.row}>
                    <time>
                      {Number.isFinite(stamp(e))
                        ? new Date(stamp(e)).toLocaleString(undefined, {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })
                        : e.timestamp}
                    </time>
                    <small>{e.reason?.replaceAll("_", " ")}</small>
                  </div>
                  {e.players.map((p) => (
                    <a href={profile(p.id)} key={p.id}>
                      {name(p)}
                    </a>
                  ))}
                </article>
              ))}
              {!events.length && <p>No matching votes.</p>}
              {events.length > limit && (
                <button className={s.more} onClick={() => more(limit + 20)}>
                  Show more events ↓
                </button>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
export default function Club({ honors }: { honors: boolean }) {
  return honors ? <Honors /> : <Votes />;
}
