import { useQuery } from "@tanstack/react-query";
import { read, type Match } from "./feeds";
export const query = new URLSearchParams(location.search);
export const profile = (id: string) =>
  "player.html?id=" + encodeURIComponent(id);
export const compare = (a: string, b = "") =>
  "compare.html?" + new URLSearchParams({ p1: a, p2: b });
export const signed = (v: number | null) =>
  v == null ? "—" : (v > 0 ? "+" : "") + String(v);
export const date = (ts: number) =>
  ts
    ? new Date(ts * 1000).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "—";
export type Identity = {
  id: string;
  avatarfull?: string;
  avatarmedium?: string;
  steam_id?: string;
  steam_id64?: string;
  personaname?: string;
};
export type Standing = Identity & {
  player: string;
  elo: number | null;
  hidden: boolean;
  games: number;
  wins: number;
  losses: number;
  ties: number;
  record: string;
  is_active: boolean;
  elo_delta_recent: number | null;
  elo_trend: number[];
  recent_form: {
    result: string;
    is_mvp: boolean;
    match_id?: string;
    map_name?: string | null;
    score_blue?: number | null;
    score_red?: number | null;
    created_at?: number;
    delta?: number;
  }[];
};
export function useData<T>(path: string, enabled = true) {
  return useQuery({
    queryKey: ["players", path],
    queryFn: async ({ signal }) =>
      (await read<{ data: T }>("/api/" + path, signal)).data,
    staleTime: 120000,
    enabled,
  });
}
export function usePlayers(enabled = true) {
  return useQuery({
    queryKey: ["standings"],
    enabled,
    staleTime: 120000,
    queryFn: async ({ signal }) => {
      const { data } = await read<{ data: Standing[] }>(
        "/api/leaderboard?limit=2000&days=0",
        signal,
      );
      const ranked = data
        .filter((p) => !p.hidden && p.elo != null && p.games >= 10)
        .sort((a, b) => b.elo! - a.elo!);
      const ranks = new Map(ranked.map((p, i) => [p.id, i + 1]));
      return {
        ranked,
        ranks,
        all: [...data].sort((a, b) => a.player.localeCompare(b.player)),
      };
    },
  });
}
export function matches(p: Standing, q: string) {
  const term = q.trim().toLowerCase();
  return [p.player, p.id, p.steam_id, p.steam_id64, p.personaname].some((v) =>
    v?.toLowerCase().includes(term),
  );
}
export type Point = { ts: number; elo: number; delta: number };
export type PlayerData = {
  player: Identity & { name: string };
  ratings: {
    elo: number | null;
    hidden: boolean;
    standings_rank?: number | null;
    peak_elo: number | null;
    mapRecords?: { map: string; games: number; wins: number; losses: number; ties: number }[];
    history: Point[];
    elo_window: { games: number; delta: number | null };
    games: number;
    record: string;
    wins: number;
    losses: number;
    ties: number;
    win_pct: number;
    best_streak: number;
    worst_streak: number;
    pugs_per_week: number;
    last_game_at: number;
    is_active: boolean;
  };
  hampalyzer: {
    linked: boolean;
    matches: number;
    kills: number;
    deaths: number;
    kdr: number;
    damage: number;
    team_damage: number;
    damage_taken: number;
    caps: number;
    touches: number;
    initial_touches: number;
    flag_time: number;
    conc_jumps: number;
    mvp_games: number;
  };
  classes: { class: string; hours: number; matches: number; pct: number }[];
};
export type Game = Match & {
  winner: string;
  delta: number | null;
  before: number | null;
  after: number | null;
  is_mvp: boolean;
  server_name: string;
};
export type Shared = {
  players: Record<
    "p1" | "p2",
    { id: string; name: string; hidden: boolean; elo: number | null }
  >;
  stats: {
    teammate: { gp: number; w: number; l: number; t: number; win_pct: number };
    opponent: {
      gp: number;
      p1_w: number;
      p2_w: number;
      t: number;
      p1_win_pct: number;
      p2_win_pct: number;
    };
  };
  matches: (Match & { relation: string; result: string; winner: string })[];
  count: number;
};
