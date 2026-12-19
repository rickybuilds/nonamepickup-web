import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search, X, ChevronRight } from "lucide-react";
import { read } from "./feeds";
import { profile } from "./players";
import { Avatar, Failure, Gem, useSupporters } from "./PlayerUI";
import s from "./club.module.css";
type Person = {
  steam_id: string;
  current_name: string;
  discord_id?: string;
  discord_name?: string;
  current_server: string;
  connection_count: number;
  last_seen: string;
  alias_count: number;
  ip_count: number;
  current_ip?: string;
  avatarfull?: string;
  avatarmedium?: string;
  avatar?: string;
};
type Feed = {
  data: Person[];
  summary: {
    known_players: number;
    total_connections: number;
    unlinked_players: number;
    last_updated: string;
    filters: Record<string, number>;
  };
  pagination: { total: number };
};
type Seen = { times_seen: number; last_seen: string };
type Network = Seen & {
  ip: string;
  lookup_token?: string;
  steam_id_count: number;
};
type Detail = {
  player: Person;
  aliases: (Seen & { alias: string })[];
  ips: Network[];
};
const filters = [
  ["all", "All"],
  ["recent", "Recently seen"],
  ["unlinked", "Unlinked"],
  ["multiple_aliases", "Multiple aliases"],
  ["multiple_ips", "Multiple IPs"],
];
const base = "/api/player-identities",
  size = 10;
const number = (n?: number) => (n == null ? "—" : Number(n).toLocaleString());
function date(v: string) {
  if (!v) return "—";
  const t = Number(v),
    d = new Date(Number.isFinite(t) ? (t < 1e11 ? t * 1000 : t) : v);
  return Number.isFinite(+d)
    ? d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
    : "—";
}
function Name({ p }: { p: Person }) {
  const gems = useSupporters(),
    name = p.current_name || "Unknown player";
  return (
    <span className={s.name}>
      <Avatar
        name={name}
        person={{
          id: p.steam_id,
          avatarfull: p.avatarfull || p.avatarmedium || p.avatar,
        }}
      />
      <span>
        {name} {p.discord_id && gems?.has(p.discord_id) && <Gem />}
        <small>{p.discord_name || "No Discord name"}</small>
      </span>
    </span>
  );
}
function Shared({
  id,
  network,
  choose,
}: {
  id: string;
  network: Network;
  choose: (id: string) => void;
}) {
  const feed = useQuery({
    queryKey: ["overlap", id, network.lookup_token],
    gcTime: 0,
    queryFn: ({ signal }) =>
      read<{ data: (Seen & Person)[] }>(
        base +
          "/ip/" +
          encodeURIComponent(id) +
          "/" +
          encodeURIComponent(network.lookup_token!),
        signal,
      ),
  });
  return (
    <>
      <h2>{network.ip}</h2>
      <p>Players seen on this shared connection may be different people.</p>
      {feed.isError ? (
        <Failure what="shared history" retry={feed.refetch} />
      ) : !feed.data ? (
        <p>Loading history…</p>
      ) : (
        <>
          <h3>{number(feed.data.data.length)} players</h3>
          {feed.data.data.map((p) => (
            <button
              className={s.history}
              key={p.steam_id}
              onClick={() => choose(p.steam_id)}
            >
              <strong>{p.current_name || p.steam_id}</strong>
              <span>
                {number(p.times_seen)} connections
                <small>{date(p.last_seen)}</small>
              </span>
            </button>
          ))}
        </>
      )}
    </>
  );
}
function Details({
  id,
  choose,
  close,
}: {
  id: string;
  choose: (id: string) => void;
  close: () => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [network, show] = useState<Network>();
  const { data, isError, refetch } = useQuery({
    queryKey: ["identity", id],
    gcTime: 0,
    queryFn: ({ signal }) =>
      read<Detail>(base + "/" + encodeURIComponent(id), signal),
  });
  useEffect(() => {
    const el = modal.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    modal.current!.scrollTop = 0;
    modal.current!.querySelector("button")?.focus();
  }, [network, id]);
  const p = data?.player;
  return (
    <dialog
      ref={modal}
      className={s.drawer}
      aria-label={network ? "Shared connection" : "Player history"}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      onCancel={(e) => {
        e.preventDefault();
        network ? show(undefined) : close();
      }}
    >
      <div>
        <div className={s.row}>
          {network ? (
            <button onClick={() => show(undefined)}>← Player history</button>
          ) : (
            <span className={s.kicker}>Player history</span>
          )}
          <button aria-label="Close details" onClick={close}>
            <X />
          </button>
        </div>
        {network ? (
          <Shared
            network={network}
            id={id}
            choose={(next) => {
              show(undefined);
              choose(next);
            }}
          />
        ) : isError ? (
          <Failure what="player history" retry={refetch} />
        ) : !p ? (
          <p>Loading player…</p>
        ) : (
          <>
            <Name p={p} />
            {p.discord_id && <a href={profile(p.discord_id)}>Full profile →</a>}
            <dl>
              {[
                ["Steam ID", p.steam_id],
                ["Discord ID", p.discord_id || "Unlinked"],
                ["Connections", number(p.connection_count)],
                ["Last server", p.current_server],
                ["Last seen", date(p.last_seen)],
                ["Last IP", p.current_ip],
              ].map(([key, val]) => (
                <div className={s.row} key={key}>
                  <dt>{key}</dt>
                  <dd>{val || "—"}</dd>
                </div>
              ))}
            </dl>
            <h3>Aliases · {data.aliases.length}</h3>
            {data.aliases.map((row) => (
              <div className={s.history} key={row.alias}>
                <strong>
                  {row.alias}
                  {row.alias === p.current_name && <small>Current</small>}
                </strong>
                <span>
                  {number(row.times_seen)} times
                  <small>{date(row.last_seen)}</small>
                </span>
              </div>
            ))}
            {!data.aliases.length && <p>No aliases recorded.</p>}
            <h3>Masked IPs · {data.ips.length}</h3>
            {data.ips.map((row, i) => (
              <div className={s.history} key={i}>
                {row.lookup_token ? (
                  <button onClick={() => show(row)}>
                    {row.ip} · {row.steam_id_count} players →
                  </button>
                ) : (
                  <strong>{row.ip || "—"}</strong>
                )}
                <span>
                  {number(row.times_seen)} connections
                  <small>{date(row.last_seen)}</small>
                </span>
              </div>
            ))}
            {!data.ips.length && <p>No IP history recorded.</p>}
          </>
        )}
      </div>
    </dialog>
  );
}
export default function Tracker() {
  const input = useRef<HTMLInputElement>(null);
  const initial =
    new URLSearchParams(location.search).get("q")?.trim().slice(0, 120) ?? "";
  const [text, type] = useState(initial),
    [q, search] = useState(initial),
    [filter, select] = useState("all"),
    [page, go] = useState(1),
    [id, choose] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => {
      search(text.trim());
      go(1);
    }, 240);
    return () => clearTimeout(timer);
  }, [text]);
  useEffect(() => {
    function focus(e: KeyboardEvent) {
      if (
        !id &&
        !document.querySelector("dialog[open]") &&
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "k"
      ) {
        e.preventDefault();
        input.current?.focus();
      }
    }
    document.addEventListener("keydown", focus);
    return () => document.removeEventListener("keydown", focus);
  }, [id]);
  const { data, isError, refetch, isFetching, isPlaceholderData } =
    useQuery<Feed>({
      queryKey: ["identities", filter, q, page],
      placeholderData: (previous) => previous,
      queryFn: ({ signal }) =>
        read<Feed>(
          base +
            "?" +
            new URLSearchParams({
              page: String(page),
              limit: String(size),
              filter,
              q,
            }),
          signal,
        ),
    });
  const info = data?.summary,
    total = data?.pagination.total ?? 0,
    pages = Math.max(1, Math.ceil(total / size));
  return (
    <main className={s.page}>
      <div className={s.row}>
        <div>
          <p className={s.kicker}>TFC tracker</p>
          <h1>
            Identity <em>history</em>
          </h1>
        </div>
        {info && <small>Updated {date(info.last_updated)}</small>}
      </div>
      <div className={s.stats}>
        {[
          [number(info?.known_players), "Known players"],
          [number(info?.total_connections), "Connections"],
          [number(info?.unlinked_players), "Unlinked players"],
        ].map(([value, label]) => (
          <div key={label}>
            <b>{value}</b>
            {label}
          </div>
        ))}
      </div>
      <label className={s.search}>
        <Search size={20} />
        <input
          ref={input}
          type="search"
          aria-label="Search player records"
          placeholder="Name, alias, Steam ID or Discord ID"
          value={text}
          maxLength={120}
          onChange={(e) => type(e.target.value)}
        />
        <kbd>{navigator.platform.includes("Mac") ? "⌘" : "Ctrl"} K</kbd>
      </label>
      <div className={s.filters} role="group" aria-label="Player filters">
        {filters.map(([key, label]) => (
          <button
            key={key}
            aria-pressed={filter === key}
            onClick={() => {
              select(key);
              go(1);
            }}
          >
            {label} <small>{number(info?.filters[key])}</small>
          </button>
        ))}
      </div>
      {isError ? (
        <Failure what="connections" retry={refetch} />
      ) : !data ? (
        <p role="status">Loading records…</p>
      ) : (
        <section aria-busy={isFetching}>
          <div className={s.row}>
            <h2>Player records</h2>
            <small role="status">
              {isPlaceholderData ? "Searching…" : number(total) + (total === 1 ? " match" : " matches")}
            </small>
          </div>
          <div className={s.labels}>
            <span>Player</span>
            <span>Steam / Discord ID</span>
            <span>Last server</span>
            <span>Connections</span>
            <span>Last seen</span>
            <span>History</span>
          </div>
          {data.data.map((p) => (
            <button
              key={p.steam_id}
              className={s.record}
              onClick={() => choose(p.steam_id)}
            >
              <Name p={p} />
              <span>
                {p.steam_id}
                <small>{p.discord_id || "Unlinked"}</small>
              </span>
              <span>{p.current_server || "—"}</span>
              <span>
                {number(p.connection_count)}
                <small>connections</small>
              </span>
              <span>{date(p.last_seen)}</span>
              <span>
                {number(p.alias_count)} {p.alias_count === 1 ? "alias" : "aliases"}
                <small>{number(p.ip_count)} {p.ip_count === 1 ? "IP" : "IPs"}</small>
              </span>
              <ChevronRight size={17} />
            </button>
          ))}
          {!total && (
            <p>No matching players. Try a shorter name or change the filter.</p>
          )}
          {pages > 1 && (
            <div className={s.pager}>
              <button
                disabled={page <= 1 || isFetching}
                onClick={() => go(page - 1)}
              >
                ← Previous
              </button>
              {Array.from(new Set([1, page - 1, page, page + 1, pages]))
                .filter((n) => n >= 1 && n <= pages)
                .map((n, i, list) => (
                  <span key={n}>
                    {i > 0 && n - list[i - 1] > 1 ? "…" : ""}
                    <button
                      disabled={isFetching}
                      aria-current={page === n ? "page" : undefined}
                      onClick={() => go(n)}
                    >
                      {n}
                    </button>
                  </span>
                ))}
              <button
                disabled={page >= pages || isFetching}
                onClick={() => go(page + 1)}
              >
                Next →
              </button>
            </div>
          )}
        </section>
      )}
      {id && <Details id={id} choose={choose} close={() => choose("")} />}
    </main>
  );
}
