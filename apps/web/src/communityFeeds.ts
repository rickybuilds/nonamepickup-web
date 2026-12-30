import { useQuery } from "@tanstack/react-query";
import { read } from "./feeds";

export type Person = { id: string | null; player: string };
type Legend = Person & {
  label: string;
  value: number;
  display: string | null;
  unit: string;
};
type Summary = {
  totalMatches: number;
  uniquePlayers: number;
  firstMatchAt: number | null;
} & Record<`${"matches" | "uniquePlayers"}${"1d" | "7d" | "30d"}`, number>;
type Feeds = {
  home: { summary: Summary; playerLegends: Legend[] };
  "stats/players": { topActiveList: (Person & { games: number })[] };
  "stats/streaks": { currentStreakLeaders: (Person & { wins: number })[] };
  "stats/mostGamesAndTies": {
    mostGames: (Person & { count: number; date: string })[];
  };
  "stats/mvps?limit=5": {
    leaders: (Person & { mvp_games: number })[];
    rateLeader:
      (Person & { games: number; mvp_games: number; mvp_pct: number }) | null;
  };
  "topplayers?days=30": (Person & {
    delta: number;
    hidden: boolean;
    record: string;
  })[];
  mapaverages: {
    map: string;
    games: number;
    games7d: number;
    games30d: number;
    avgScorePerTeam: number | null;
  }[];
};
export function useFeed<K extends keyof Feeds>(key: K) {
  return useQuery({
    queryKey: ["community", key],
    queryFn: async ({ signal }) =>
      (await read<{ data: Feeds[K] }>("/api/" + key, signal)).data,
    staleTime: 300000,
    refetchInterval: 300000,
  });
}
