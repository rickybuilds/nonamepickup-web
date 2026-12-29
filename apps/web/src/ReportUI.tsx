import { useQuery } from "@tanstack/react-query";
import { site, showClassic } from "./feeds";
import h from "./home.module.css";
import s from "./analysis.module.css";
import type { ReactNode } from "react";
export const fmt = (n?: number | null) =>
  n == null ? "—" : n.toLocaleString("en-US", { maximumFractionDigits: 2 });
export const signed = (n: number) => (n > 0 ? "+" : "") + fmt(n);
export const label = (key: string) =>
  key
    .replaceAll("_", " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .replace(/Kdr/g, "K/D")
    .replace(/Mvp/g, "MVP")
    .replace("Hwguy", "HWGuy");
export const views: Record<string, string> = {
  overview: "Overview",
  players: "Records",
  "per-game": "Per game",
  maps: "Maps",
  weapons: "Weapons",
  "capture-ratings": "Capture ratings",
  "defense-ratings": "Defense ratings",
  rounds: "Round comparison",
};
export function Shell({
  view,
  children,
}: {
  view: string;
  children: ReactNode;
}) {
  const award = view === "mvp";
  const width = view === "rounds" ? s.roundWidth : h.wrap;
  return (
    <main className={s.page}>
      <div className={s.hero}>
        <div className={width}>
          <h1>
            {award ? "MVP" : "Pickup"}{" "}
            <em>{award ? "breakdown" : "analytics"}</em>
          </h1>
          {showClassic && (
            <a
              href={
                site +
                location.pathname.slice(location.pathname.lastIndexOf("/")) +
                location.search +
                location.hash
              }
            >
              Classic view ↗
            </a>
          )}
        </div>
      </div>
      <div className={width}>
        <div className={s.tabs}>
          {Object.entries(views).map(([key, name]) => (
            <a
              key={key}
              aria-current={view === key ? "page" : undefined}
              href={"analytics.html#" + key}
            >
              {name}
            </a>
          ))}
          <a
            href="mvp-breakdown.html"
            aria-current={award ? "page" : undefined}
          >
            MVP breakdown
          </a>
        </div>
        {children}
      </div>
    </main>
  );
}
export function useReport<T>(url: string, prefix: string) {
  const analytics = prefix === "Analytics";
  return useQuery<{ report: T; stale: boolean; updating: boolean }>({
    queryKey: ["report", url],
    staleTime: 60000,
    refetchInterval: ({ state }) => {
      if (analytics && state.data?.updating && !state.error) return 5000;
      return state.data?.stale ? 30000 : 180000;
    },
    retryDelay: 5000,
    queryFn: async ({ signal }) => {
      const res = await fetch(url, {
        signal,
        credentials: "omit",
        cache: "no-store",
      });
      if (!res.ok) throw Error("Report unavailable");
      const body = await res.json();
      if (!body.ok || !body.data) throw Error("Missing report");
      const header = (key: string) =>
        res.headers.get("X-" + prefix + "-" + key);
      const cache = header("Cache");
      const updating = cache === "STALE";
      return {
        report: body.data as T,
        updating,
        stale: updating || cache === "BACKOFF" || header("Refresh") === "failed",
      };
    },
  });
}
export function Totals({ items }: { items: Record<string, ReactNode> }) {
  return (
    <div className={s.totals}>
      {Object.entries(items).map(([key, value]) => (
        <div key={key}>
          {key}
          <strong>{value}</strong>
        </div>
      ))}
    </div>
  );
}
type Bar = [string, number];
export function Bars({ items, benchmark }: { items: Bar[]; benchmark?: Bar }) {
  if (benchmark) items = [benchmark, ...items];
  const max = Math.max(1, ...items.map((x) => x[1]));
  return (
    <div
      className={benchmark ? s.bars + " " + s.activity : s.bars}
      style={{ gridTemplateColumns: benchmark
        ? "max-content repeat(" + (items.length - 1) + ", minmax(30px, 1fr))"
        : "repeat(" + items.length + ",1fr)" }}
    >
      {items.map(([name, n], i) => (
        <div key={i} title={name + " · " + fmt(n)}>
          <b>{fmt(n)}</b>
          <i style={{ height: (n / max) * 72 + "%" }} />
          {name}
        </div>
      ))}
    </div>
  );
}
