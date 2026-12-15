import { useState, useRef, useEffect } from "react";
import { Search, X, ArrowUpRight } from "lucide-react";
import { usePlayers, matches, profile } from "./players";
import { Avatar, Failure, Gem, useSupporters } from "./PlayerUI";
import s from "./home.module.css";

function Results({ term }: { term: string }) {
  const { data, isError, refetch } = usePlayers();
  const support = useSupporters();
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
  return (
    <>
      <small role="status">
        {rows.length
          ? rows.length +
            " matching " +
            (rows.length === 1 ? "player" : "players") +
            (rows.length > 12 ? " · showing the first 12" : "")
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
        document.querySelector("dialog[open],:fullscreen") ||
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
            <Results term={term.trim()} />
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
