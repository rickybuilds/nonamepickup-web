import { prepareVision } from "./vision";
import { fillRatings, type ScoreRow } from "./roundRatings";
import { useEffect, useRef } from "react";
import { signed } from "./players";
import { useSupporters } from "./PlayerUI";
import { names } from "./weaponNames";
import "../../../assets/js/capture-timeline.js";
import "../../../assets/js/map-vision-data.js";
import "../../../assets/js/round-playback.js";
import "../../../assets/js/match-analytics.js";
import "../../../assets/css/match-dashboard.css";
import "../../../assets/css/map-vision.css";
import "./dashboard.css";

type Player = {
  hidden?: boolean;
  delta?: number | null;
  id?: string;
  display_name?: string;
  name?: string;
  steam_id?: string;
  player_key?: string;
  profileurl?: string;
};
export type Game = {
  blueTeam: Player[];
  redTeam: Player[];
  player_stats: Player[];
};
type Host = HTMLDivElement & { mapVisionCleanup?: () => void };
declare global {
  interface Window {
    matchDashboard: {
      replay: (
        host: HTMLElement,
        game: Game & { id: string },
        round: number,
        helpers: ReturnType<typeof bindings>,
      ) => { destroy: () => void };
      mount: (
        root: Host,
        game: Game,
        helpers: ReturnType<typeof bindings>,
      ) => void;
    };
  }
}
const entities: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
const escapeHtml = (text: unknown) =>
  String(text ?? "").replace(/[&<>"']/g, (c) => entities[c]);
const matchNormName = (name?: string) =>
  name?.toLowerCase().replace(/[^a-z0-9]/g, "") || "";
function capTeamClass(team: string) {
  const key = String(team)
    .toLowerCase()
    .replace(/[\s_-]/g, "");
  return /^(1|blu)$|team1|blue/.test(key)
    ? "blue"
    : /^2$|team2|red/.test(key)
      ? "red"
      : "neutral";
}
function playerKeys(p: Player, stats?: Player) {
  const keys = [
    p.id,
    p.steam_id,
    p.player_key,
    stats?.steam_id,
    stats?.player_key,
  ]
    .filter(Boolean)
    .map(String);
  // Public rosters can supply a profile URL instead of a log key.
  const steam = p.profileurl?.match(/\/profiles\/(\d{17})(?:\/|$)/)?.[1];
  if (steam) {
    const account = BigInt(steam) - 76561197960265728n;
    if (account >= 0n)
      keys.push(steam, "STEAM_0:" + (account % 2n) + ":" + account / 2n);
  }
  return keys;
}
type Building = {
  levels?: Record<string, Record<string, number | null>>;
  dispenser_seconds?: number | null;
  notes?: string[];
};
function renderEngineerBuildings(rows: Building[]) {
  const fmt = (n: number) => n.toLocaleString();
  const matchFormatSeconds = (s: number) =>
    Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
  if (!rows.length) return "";
  function total(level: string, metric: string) {
    const values = rows.map((row) => row.levels?.[level]?.[metric]);
    return values.every(
      (value) =>
        value !== null && value !== undefined && Number.isFinite(Number(value)),
    )
      ? values.reduce<number>((sum, value) => sum + Number(value), 0)
      : null;
  }
  const levels = ["1", "2", "3"];
  if (
    ["kills", "seconds"].some((metric) => Number(total("unknown", metric)) > 0)
  )
    levels.push("unknown");
  const sum = (metric: string) => {
    const values = ["1", "2", "3", "unknown"].map((level) =>
      total(level, metric),
    );
    return values.every((value) => value !== null)
      ? values.reduce<number>((a, b) => a + Number(b), 0)
      : null;
  };
  const kills = (value: number | null) =>
    value === null ? "Unavailable" : fmt(value);
  const uptime = (value: number | null) =>
    value === null ? "Unavailable" : matchFormatSeconds(value);
  const dispenserValues = rows.map((row) => row.dispenser_seconds);
  const dispenser = dispenserValues.every(
    (value) => value !== null && value !== undefined,
  )
    ? dispenserValues.reduce<number>((a, b) => a + Number(b), 0)
    : null;
  const hasSentry = ["1", "2", "3", "unknown"].some((level) =>
    ["kills", "seconds"].some((metric) => total(level, metric) !== null),
  );
  if (!hasSentry && dispenser === null) return "";
  const notes = [
    ...new Set(
      rows.flatMap((row) => (Array.isArray(row.notes) ? row.notes : [])),
    ),
  ].filter(
    (note) =>
      note !==
      "Engineer intervals are unavailable or incomplete; engineer-relative uptime is unknown.",
  );
  return `
    <section class="match-buildings" aria-label="Engineer buildings">
      <h3>Engineer Buildings</h3>
      ${
        hasSentry
          ? `<table class="match-buildings-table">
        <caption>Building uptime</caption>
        <thead><tr><th scope="col">Sentry gun</th><th scope="col">Kills</th><th scope="col">Uptime</th></tr></thead>
        <tbody>${levels.map((level) => `<tr><th scope="row">${level === "unknown" ? "Unknown level" : `Level ${level}`}</th><td>${kills(total(level, "kills"))}</td><td>${uptime(total(level, "seconds"))}</td></tr>`).join("")}</tbody>
        <tfoot><tr><th scope="row">Total SG</th><td>${kills(sum("kills"))}</td><td>${uptime(sum("seconds"))}</td></tr></tfoot>
      </table>`
          : ""
      }
      ${dispenser !== null ? `<div class="match-mini-row match-dispenser"><span>Dispenser uptime</span><b>${uptime(dispenser)}</b></div>` : ""}
      ${notes.length ? `<details class="match-building-notes"><summary>Recording notes</summary><ul>${notes.map((note) => `<li>${escapeHtml(note)}</li>`).join("")}</ul></details>` : ""}
    </section>
  `;
}

export function bindings(game: Game, support: () => Set<string> | undefined, renderRatings?: () => void) {
  const roster = [...game.blueTeam, ...game.redTeam];
  const claimed = new Set<Player>();
  const links = new Map<Player, Player>();
  // Resolve exact IDs before trying unique display names.
  for (const byName of [false, true]) {
    for (const p of roster) {
      if (links.has(p)) continue;
      const name = matchNormName(p.name);
      if (
        byName &&
        (!name ||
          roster.filter((other) => matchNormName(other.name) === name)
            .length !== 1)
      )
        continue;
      const keys = playerKeys(p);
      const candidates = game.player_stats.filter(
        (row) =>
          !claimed.has(row) &&
          (byName
            ? matchNormName(row.display_name) === name
            : playerKeys(row).some((k) => keys.includes(k))),
      );
      if (candidates.length === 1) {
        claimed.add(candidates[0]);
        links.set(p, candidates[0]);
      }
    }
  }
  const matches = (row: Player, p: Player, stats?: Player) => {
    const keys = playerKeys(p, stats);
    const ids = playerKeys(row);
    if (ids.some((k) => keys.includes(k))) return true;
    if (ids.length && stats?.player_key) return false;
    const name = matchNormName(row.display_name);
    return (
      !!name &&
      name === matchNormName(stats?.display_name || p.name) &&
      roster.filter((r) => matchNormName(r.name) === name).length === 1
    );
  };
  return {
    classicSite: import.meta.env.BASE_URL.replace(/\/$/, ""),
    stackRounds: true,
    renderRatings,
    prepareVision,
    escapeHtml,
    escapeAttr: escapeHtml,
    weaponName: (key: string) => names[key] || key,
    matchNormName,
    playerKeys,
    renderEngineerBuildings,
    capTeamClass,
    capTeamLabel: (t: string) =>
      ({ blue: "Blue", red: "Red", neutral: t || "Team" })[capTeamClass(t)],
    findStatsForPlayer: (_: Player[], p: Player) => links.get(p),
    roundRowMatchesPlayer: matches,
    rowsForPlayer: (rows: Player[], p: Player, stats: Player) =>
      rows.filter((r) => matches(r, p, stats)),
    playerRating: ({ hidden, delta }: Player) => {
      if (hidden || delta == null || !Number.isFinite(delta)) return "";
      const tone = delta > 0 ? "gain" : delta < 0 ? "loss" : "even";
      return `<span class="report-elo ${tone}" title="Full-match Elo change">${signed(delta)} Elo</span>`;
    },
    playerLabel: (p: Player) => escapeHtml(p.name || p.display_name || p.id),
    pageSupporterBadge: (id: string) =>
      `<span data-gem="${escapeHtml(id)}" role="img" aria-label="Server supporter" title="Server supporter" ${support()?.has(String(id)) ? "" : "hidden"}> 💎</span>`,
  };
}
export default function Dashboard({ game }: { game: Game & { id: string; map_name: string; round_player_stats?: ScoreRow[] } }) {
  const host = useRef<Host>(null);
  const supporters = useSupporters();
  const badges = useRef(supporters);
  useEffect(() => {
    badges.current = supporters;
    host.current
      ?.querySelectorAll<HTMLElement>("[data-gem]")
      .forEach((node) => (node.hidden = !supporters?.has(node.dataset.gem!)));
  }, [supporters]);
  useEffect(() => {
    const root = host.current!;
    window.matchDashboard.mount(
      root,
      game,
      bindings(game, () => badges.current, () => fillRatings(root, game.map_name, String(game.id),
        game.round_player_stats ?? [])),
    );
    return () => root.mapVisionCleanup?.();
  }, [game]);
  return (
    <>
      <svg width="0" height="0" aria-hidden="true" style={{ position: "absolute" }}>
        <defs>
          <filter id="round-weapon-sharpen" colorInterpolationFilters="sRGB">
            {/* Mild edge enhancement after scaling. Preserve transparent edges. */}
            <feConvolveMatrix
              order="3"
              kernelMatrix="0 -1 0  -1 14 -1  0 -1 0"
              divisor="10"
              preserveAlpha="true"
            />
          </filter>
        </defs>
      </svg>
      <div ref={host} id="match-analytics" />
    </>
  );
}
