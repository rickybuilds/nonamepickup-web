import { useEffect, useRef, useState } from "react";
import { useQuery, useQueries } from "@tanstack/react-query";
import { Play } from "lucide-react";
import { type Match, read } from "./feeds";
import { report, when } from "./MatchList";
import { MapImage } from "./Results";
import { Failure } from "./PlayerUI";
import s from "./watch.module.css";

export function playback(id: string, round: number) {
  return (
    "round-playback.html?" +
    new URLSearchParams({ match: id, round: String(round) })
  );
}
export function useRounds(id: string, secondary = false) {
  const maps = useQuery({
    meta: { secondary },
    queryKey: ["overview-files"],
    staleTime: 3600000,
    queryFn: async ({ signal }) => {
      const res = await fetch("/assets/tfc/overviews/manifest.json", {
        signal,
        credentials: "omit",
      });
      if (!res.ok) throw Error("Overview list unavailable");
      return (await res.json()) as Record<string, string>;
    },
  });
  const rounds = useQueries({
    queries: [1, 2].map((round) => ({
      meta: { secondary },
      queryKey: ["recordings", id, round],
      enabled: !!id,
      staleTime: 60000,
      refetchInterval: 60000,
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const res = await fetch(
          "/api/pickup-replays/viewer/" +
            encodeURIComponent(id) +
            "/" +
            round +
            "/availability",
          { signal, credentials: "omit" },
        );
        if (!res.ok) throw Error("Recording status unavailable");
        const result = await res.json();
        return {
          round,
          available: result.available === true,
          map: String(result.map || "").toLowerCase(),
        };
      },
    })),
  });
  const available = rounds.flatMap((q) => (q.data?.available ? [q.data] : []));
  return {
    playable: available.filter((r) => maps.data?.[r.map]).map((r) => r.round),
    loading: maps.isPending || rounds.some((q) => q.isPending),
    error: maps.isError || rounds.some((q) => q.isError),
    retry: () => {
      if (maps.isError) maps.refetch();
      rounds.forEach((q) => {
        if (q.isError) q.refetch();
      });
    },
    unmapped: available.some((r) => !maps.data?.[r.map]),
  };
}
function RecordingOptions({ id }: { id: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!ref.current || !("IntersectionObserver" in window)) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "240px" },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return (
    <div className={s.play} ref={ref}>
      {visible && <RoundLinks id={id} />}
    </div>
  );
}
function RoundLinks({ id }: { id: string }) {
  const { playable, loading, error, retry, unmapped } = useRounds(id, true);
  if (error && !playable.length)
    return <button onClick={retry}>Retry availability</button>;
  if (loading) return <span>Checking rounds…</span>;
  if (!playable.length)
    return (
      <span>
        {unmapped ? "Map overview unavailable" : "No recording available"}
      </span>
    );
  return (
    <>
      {error && <button onClick={retry}>Retry missing round</button>}
      {playable.map((n) => (
        <a
          key={n}
          href={playback(id, n)}
          aria-label={"Play " + id + " round " + n}
        >
          <Play size={14} fill="currentColor" />
          Round {n}
        </a>
      ))}
    </>
  );
}
export function FindRecording({ id }: { id?: string }) {
  return (
    <form
      className={s.lookup}
      action="round-playback.html"
      onSubmit={(e) => {
        const input = e.currentTarget.elements.namedItem(
          "match",
        ) as HTMLInputElement;
        input.value = input.value.trim().replace(/^#/, "").toUpperCase();
      }}
    >
      <input
        type="search"
        name="match"
        aria-label="Match ID"
        placeholder="Match ID"
        maxLength={64}
        required
        defaultValue={id}
      />
      <button>Find recording</button>
    </form>
  );
}
export function Recordings({ compact = false }: { compact?: boolean }) {
  const size = 4;
  const page = compact
    ? 1
    : Math.max(
        1,
        parseInt(new URLSearchParams(location.search).get("page") || "1") || 1,
      );
  const { data, isError, refetch } = useQuery({
    queryKey: ["recorded-pickups", page],
    queryFn: ({ signal }) =>
      read<{ data: Match[]; total: number }>(
        "/api/matches?limit=" + size + "&offset=" + (page - 1) * size,
        signal,
      ),
    refetchInterval: page === 1 ? 60000 : false,
  });
  return (
    <section className={s.recordings}>
      <div className={s.row}>
        {compact ? (
          <>
            <h2>Recorded pickups</h2>
            <a href="round-playback.html">Browse recordings →</a>
          </>
        ) : (
          <>
            <h2>Match archive</h2>
            <a href="matches.html">Search all matches →</a>
          </>
        )}
      </div>
      {isError ? (
        <Failure what="recent matches" retry={refetch} />
      ) : !data ? (
        <p role="status">Loading recent matches…</p>
      ) : (
        <>
          <div className={s.films}>
            {data.data.map((m) => (
              <article key={m.id}>
                <a className={s.cover} href={report(m.id)}>
                  <MapImage name={m.map_name} />
                  <strong>{m.map_name}</strong>
                  <span>#{m.id} ↗</span>
                </a>
                <small>{when(m.created_at)}</small>
                <RecordingOptions id={m.id} />
              </article>
            ))}
          </div>
          {!data.data.length && (
            <p>
              No pickups on this page.{" "}
              <a href="round-playback.html">Latest matches →</a>
            </p>
          )}
          {!compact && (
            <div className={s.pager}>
              {page > 1 && <a href={"?page=" + (page - 1)}>← Newer</a>}Page{" "}
              {page} of {Math.max(1, Math.ceil(data.total / size))}
              {page * size < data.total && (
                <a href={"?page=" + (page + 1)}>Older →</a>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
