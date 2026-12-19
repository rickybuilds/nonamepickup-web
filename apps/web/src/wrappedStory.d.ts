export type Recap = { name: string; elo: unknown[]; period: { year: number } };
export function story(
  data: Recap,
  community: boolean,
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
export function fortress(
  index: number,
  headline: string,
  award?: boolean,
): string;
