import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Map as MapIcon } from "lucide-react";
import { read } from "./feeds";
import { query } from "./players";
import { useFeed } from "./communityFeeds";
import { Failure } from "./PlayerUI";
import {
  MatchList,
  Pager,
  includes,
  type Fixture,
  gap,
  arena,
} from "./MatchList";
import h from "./home.module.css";
import p from "./players.module.css";
import s from "./match.module.css";


type Batch = { data: Fixture[]; total: number };
function request(offset: number, limit: number, signal: AbortSignal) {
  return read<Batch>(
    "/api/matches?includePending=1&limit=" + limit + "&offset=" + offset,
    signal,
  );
}
async function fullArchive(signal: AbortSignal) {
  const first = await request(0, 5000, signal);
  const rows = first.data;
  while (rows.length < first.total) {
    const next = await request(rows.length, 5000, signal);
    if (!next.data.length) break;
    rows.push(...next.data);
  }
  return {
    data: [...new Map(rows.map((m) => [m.id, m])).values()],
    total: first.total,
  };
}
const sorts = ["Newest first", "Oldest first", "Highest total", "Lowest total"];
const types = [
  "All results",
  "Blue wins",
  "Red wins",
  "Ties",
  "Margin under 25",
  "Margin up to 25",
  "Margin over 25",
  "Live",
  "Pending",
  "Playtest",
];
function meets(m: Fixture, type: string) {
  if (type === "All results") return true;
  if (["Live", "Pending", "Playtest"].includes(type))
    return m.status === (type === "Live" ? "in_progress" : type.toLowerCase());
  if (m.status !== "completed") return false;
  if (type === "Blue wins" || type === "Red wins" || type === "Ties")
    return (
      m.winner === { "Blue wins": "BLUE", "Red wins": "RED", Ties: "TIE" }[type]
    );
  const margin = gap(m);
  return (
    margin != null &&
    (type === "Margin under 25"
      ? margin < 25
      : type === "Margin up to 25"
        ? margin <= 25
        : margin > 25)
  );
}
export default function Archive() {
  const maps = useFeed("mapaverages");
  const [params, set] = useState(query);
  const q = params.get("q") || "",
    map = params.get("map") || "",
    type = params.get("result") || types[0],
    sort = params.get("sort") || sorts[0];
  const requested = Number(params.get("size"));
  const size = [20, 25, 50, 100].includes(requested) ? requested : 20;
  const page = Math.min(
    50001,
    Math.max(1, parseInt(params.get("page") || "1") || 1),
  );
  function update(key: string, value: string) {
    const next = new URLSearchParams(params);
    next.delete("page");
    if (value) next.set(key, value);
    else next.delete(key);
    set(next);
    history.replaceState(null, "", "matches.html?" + next);
  }
  const [draft, setDraft] = useState(q);
  useEffect(() => {
    if (draft === q) return;
    const timer = setTimeout(() => update("q", draft), 250);
    return () => clearTimeout(timer);
  }, [draft, params]);
  const full = !!(q.trim() || map || type !== types[0] || sort !== sorts[0]);
  const listing = useQuery({
    queryKey: ["archive", size, page, q, map, type, sort],
    staleTime: 120000,
    queryFn: ({ signal }) =>
      read<Batch & { archive?: boolean }>(
        "/api/matches?" +
          new URLSearchParams({
            includePending: "1",
            archive: "1",
            limit: String(size),
            offset: String((page - 1) * size),
            q: q.trim(),
            map,
            result: type,
            sort,
          }),
        signal,
      ),
  });
  // Earlier APIs ignore the archive parameters. Reuse one download across legacy filters.
  const legacy = full && !!listing.data && !listing.data.archive;
  const fallback = useQuery({
    queryKey: ["legacy-archive"],
    enabled: legacy,
    staleTime: 120000,
    queryFn: ({ signal }) => fullArchive(signal),
  });
  const { data, isError, refetch } = legacy ? fallback : listing;
  const rows = !legacy
    ? (data?.data ?? [])
    : (data?.data ?? []).filter(
        (m) =>
          (!map || m.map_name === map) &&
          (!q || includes(m, q)) &&
          meets(m, type),
      );
  if (legacy && sort === sorts[1]) rows.reverse();
  if (legacy && (sort === sorts[2] || sort === sorts[3])) {
    const total = (m: Fixture) => Number(m.score_blue) + Number(m.score_red);
    rows.sort((a, b) =>
      gap(a) == null
        ? Number(gap(b) != null)
        : gap(b) == null
          ? -1
          : (total(a) - total(b)) * (sort === sorts[2] ? -1 : 1),
    );
  }
  const count = legacy ? rows.length : (data?.total ?? 0);
  const pages = Math.ceil(count / size);
  const go = (n: number) => {
    update("page", String(n));
    window.scrollTo(0, 0);
  };
  return (
    <main className={p.page}>
      <div className={p.mast}>
        <div className={h.wrap}>
          <div className={h.label}>Team Fortress Classic / 4v4</div>
          <div className={p.between}>
            <h1>
              Match <em>archive</em>
            </h1>
            <a className={p.cta} href="map.html">
              <MapIcon size={18} /> Browse maps
            </a>
          </div>
        </div>
      </div>
      <div className={h.wrap}>
        <div className={s.tools}>
          <input
            type="search"
            aria-label="Search matches"
            placeholder="Player, map or match ID"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <select
            aria-label="Map"
            value={map}
            onChange={(e) => update("map", e.target.value)}
          >
            <option value="">All maps</option>
            {maps.data
              ?.filter((m) => m.map)
              .map((m) => (
                <option key={m.map}>{m.map}</option>
              ))}
          </select>
          <select
            aria-label="Result"
            value={type}
            onChange={(e) => update("result", e.target.value)}
          >
            {types.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <select
            aria-label="Order"
            value={sort}
            onChange={(e) => update("sort", e.target.value)}
          >
            {sorts.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <a href="matches.html">Reset</a>
        </div>
        {isError ? (
          <Failure what="matches" retry={refetch} />
        ) : !data ? (
          <p role="status">
            {full ? "Searching the archive…" : "Loading matches…"}
          </p>
        ) : (
          <>
            <div className={p.between}>
              <small>
                {count.toLocaleString()} {count === 1 ? "match" : "matches"}{" "}
                {pages > 0 && " · Page " + page + " of " + pages}
              </small>
              <select aria-label="Matches per page" value={size} onChange={e => update("size", e.target.value)}>
                {[20, 25, 50, 100].map(n => <option value={n} key={n}>{n} per page</option>)}
              </select>
              {map && <a href={arena(map)}>Map profile →</a>}
            </div>
            {page > 1 && page > pages ? (
              <button onClick={() => go(1)}>Return to page 1</button>
            ) : (
              <MatchList openReport
                rows={
                  legacy ? rows.slice((page - 1) * size, page * size) : rows
                }
              />
            )}
            <Pager page={page} total={pages} move={go} />
          </>
        )}
      </div>
    </main>
  );
}
