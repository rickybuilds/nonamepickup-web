import { useQuery } from "@tanstack/react-query";

export const site = "https://nonamepickup.servehalflife.com";
type Player = { id: string; name: string };
type Queue = {
  count: number;
  max: number;
  players: Player[];
  liveMatches: unknown[];
};
export type Match = {
  id: string;
  map_name: string;
  created_at: number;
  score_blue: number | null;
  score_red: number | null;
  blueTeam: Player[];
  redTeam: Player[];
};

async function read<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal, credentials: "omit" });
  if (!response.ok) throw new Error("Feed unavailable");
  const body = await response.json();
  if (body?.ok !== true) throw new Error("Feed unavailable");
  return body;
}

export function useQueue() {
  return useQuery({
    queryKey: ["queue"],
    queryFn: ({ signal }) => read<Queue>("/api/queue", signal),
    refetchInterval: 15000,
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
