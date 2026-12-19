import { useQuery } from "@tanstack/react-query";
import { read } from "./feeds";
import { useState, useRef, useEffect } from "react";
import { Search, X, ArrowUpRight } from "lucide-react";
import { type Identity, usePlayers, matches, profile } from "./players";
import { Avatar, Failure, Gem, useSupporters } from "./PlayerUI";
import s from "./home.module.css";

type Hit = Identity & { player: string };
function Results({ term }: { term: string }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 200);
    return () => clearTimeout(timer);
  }, []);
  const directory = useQuery({
    queryKey: ["directory", term],
    enabled: ready,
    staleTime: 60000,
    queryFn: ({ signal }) =>
      read<{ directory?: boolean; data: Hit[] }>(
        "/api/players/search?directory=1&limit=13&q=" +
          encodeURIComponent(term),
        signal,
      ),
  });
  if (directory.isError || (directory.data && !directory.data.directory))
    return <LegacyResults term={term} />;
  if (!directory.data) return <p role="status">Searching…</p>;
  return <Hits rows={directory.data.data} term={term} />;
}
function LegacyResults({ term }: { term: string }) {
  const { data, isError, refetch } = usePlayers();

  if (isError) return <Failure what="players" retry={refetch} />;
  if (!data) return <p role="status">Searching…</p>;
  const q = term.toLowerCase();
  const rows = data.all
    .filter((p) => matches(p, q))
    .sort(
      (a, b) =>
        Number(b.player.toLowerCase().startsWith(q)) -
        Number(a.player.toLowerCase().startsWith(q)),
    );
  return <Hits rows={rows} term={term} />;
}
function Hits({ rows, term }: { rows: Hit[]; term: string }) {
  const support = useSupporters();
  return (
    <>
      <small role="status">
        {rows.length
          ? rows.length > 12
            ? "Showing the first 12 matches"
            : rows.length +
              " matching " +
              (rows.length === 1 ? "player" : "players")
          : "No matching players"}
      </small>
      {rows.slice(0, 12).map((p) => (
        <a key={p.id} href={profile(p.id)}>
          <Avatar name={p.player} person={p} />
          <span>
            {p.player} {support?.has(p.id) && <Gem />}
            <small>{p.personaname || p.steam_id || "Pickup profile"}</small>
          </span>
          <ArrowUpRight size={16} />
        </a>
      ))}
      <a href={"tracker.html?q=" + encodeURIComponent(term)}>
        Search alias history →
      </a>
    </>
  );
}
export default function QuickFind() {
  const modal = useRef<HTMLDialogElement>(null),
    input = useRef<HTMLInputElement>(null);
  const [term, set] = useState("");
  function open() {
    modal.current?.showModal();
    input.current?.focus();
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        e.key !== "/" ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.defaultPrevented ||
        document.querySelector("dialog[open],:fullscreen,[data-expanded=true]") ||
        (e.target as Element)?.closest?.(
          "input,textarea,select,[contenteditable]",
        )
      )
        return;
      e.preventDefault();
      open();
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);
  return (
    <>
      <button
        className={s.find}
        aria-label="Search players"
        aria-keyshortcuts="/"
        title="Search players (/)"
        onClick={open}
      >
        <Search size={19} />
      </button>
      <dialog
        ref={modal}
        className={s.finder}
        aria-label="Player search"
        onClose={() => set("")}
        onClick={(e) => {
          if (e.target === modal.current) modal.current.close();
        }}
      >
        <div>
          <div>
            <Search size={20} />
            <input
              ref={input}
              type="search"
              placeholder="Name, Steam ID or Discord ID"
              aria-label="Player name or ID"
              maxLength={120}
              value={term}
              onChange={(e) => set(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && term.trim())
                  modal.current
                    ?.querySelector<HTMLAnchorElement>('a[href^="player.html"]')
                    ?.click();
              }}
            />
            <button
              aria-label="Close search"
              onClick={() => modal.current?.close()}
            >
              <X size={20} />
            </button>
          </div>
          {term.trim() ? (
            <Results key={term.trim()} term={term.trim()} />
          ) : (
            <>
              <small>Find a player or browse the directory</small>
              <a href="leaderboard.html">Player standings →</a>
              <a href="compare.html">Compare players →</a>
              <a href="tracker.html">Identity history →</a>
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
