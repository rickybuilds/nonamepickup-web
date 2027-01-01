type StreakGame = [string, string, string, number | null, number | null];
export function served(seconds: number): string;
export type Recap = {
  jailRows?: { name: string; stays: number; seconds: number }[];
  streakGames?: { wins?: StreakGame[]; losses?: StreakGame[] };
  stats: {
    games: number;
    wins?: number;
    losses?: number;
    ties?: number;
    seconds?: number;
  };
  social?: { mapsgames?: [string, ...number[]] };
  name: string;
  elo: unknown[];
  peakElo?: number;
  period: { year: number };
};
export function profileAwards(data: Recap): {
  key: string;
  title: string;
  shared: boolean;
  partners: string[];
  result: string;
}[];
export function story(
  data: Recap,
  community: boolean,
  weaponNames?: Record<string, string>,
): {
  period: string;
  slides: {
    tag: string;
    headline: string;
    subtitle: string;
    text: string;
    detail: string;
    extra: string;
  }[];
};
export const personalCover: string;
export function fortress(
  index: number,
  headline: string,
  award?: boolean,
): string;
