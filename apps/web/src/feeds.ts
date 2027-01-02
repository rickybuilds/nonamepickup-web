import { sessions, waiting } from "./liveData";
import { useQuery } from "@tanstack/react-query";

// Publishing a preview must never enable community writes by accident.
export const canPost =
  import.meta.env.MODE === "release" &&
  import.meta.env.BASE_URL === "/" &&
  location.hostname === "nonamepickup.servehalflife.com" &&
  location.protocol === "https:";
export const showClassic =
  import.meta.env.BASE_URL !== "/" || import.meta.env.DEV;
export const site = "https://nonamepickup.servehalflife.com";
export type Player = { id: string; name: string };
type Queue = {
  count: number;
  max: number;
  players: Player[];
  liveMatches: Live[];
};
type LivePlayer =
  | string
  | {
      id?: string;
      discord_id?: string;
      player_id?: string;
      name?: string;
      player?: string;
      display_name?: string;
    };
type Sides = Partial<Record<"blue" | "red" | "team1" | "team2", LivePlayer[]>>;
type Capture = {
  player?: string;
  text?: string;
  scoreValue?: number;
  teamLabel?: string;
  ts?: number;
  capNumber?: number;
};
export type Live = Sides & {
  active?: boolean;
  updated_at?: number;
  blueTeam?: LivePlayer[];
  redTeam?: LivePlayer[];
  teams?: Sides;
  rosters?: Sides;
  players?: LivePlayer[];
  events?: Capture[];
  lastCap?: Capture;
  liveCaps?: number;
  playerClasses?: Record<string, string>;
  match_id?: string;
  map?: string;
  serverKey?: string;
  round?: number;
  timeleft?: string;
  currentScore?: number;
  halfScores?: { blue?: number; red?: number }[];
  score_blue?: number;
  score_red?: number;
  blue_score?: number;
  red_score?: number;
};
export type Match = {
  id: string;
  serverKey?: string | null;
  map_name: string;
  status: string;
  created_at: number;
  score_blue: number | null;
  score_red: number | null;
  blueTeam: Player[];
  redTeam: Player[];
};

export async function read<T>(url: string, signal: AbortSignal): Promise<T> {
  if (!canPost && url.startsWith("/api/match/") && !url.endsWith("/preview")) {
    // A legacy match GET can write an MVP. Never fall back to it in preview.
    url += "/preview";
  }
  const response = await fetch(url, { signal, credentials: "omit", cache: "no-store" });
  if (!response.ok) throw new Error("Feed unavailable");
  const body = await response.json();
  if (body?.ok !== true) throw new Error("Feed unavailable");
  return body;
}

export function useQueue(interval = 15000) {
  return useQuery({
    queryKey: ["queue"],
    queryFn: async ({ signal }) => {
      const queue = await read<Queue>("/api/queue", signal);
      const players = waiting(queue.players, sessions(queue.liveMatches ?? [], []));
      return { ...queue, players, count: players.length };
    },
    refetchInterval: interval,
  });
}

export function useResults() {
  return useQuery({
    queryKey: ["completed", 20],
    queryFn: async ({ signal }) =>
      (await read<{ data: Match[] }>("/api/matches?limit=20", signal)).data,
    refetchInterval: 60000,
  });
}

export function usePending(interval = 30000) {
  return useQuery({
    queryKey: ["recent-with-live"],
    queryFn: async ({ signal }) =>
      (
        await read<{ data: Match[] }>(
          "/api/matches?limit=50&includePending=1",
          signal,
        )
      ).data.filter((row) => row.status === "in_progress"),
    refetchInterval: interval,
  });
}
