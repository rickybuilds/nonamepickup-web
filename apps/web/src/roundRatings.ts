import { useQuery } from "@tanstack/react-query";

export const metrics = [
  "kills", "deaths", "kdr", "enemy_damage", "flag_captures", "flag_touches",
  "initial_touches", "flag_time_seconds", "flag_carrier_kills", "sentry_kills",
  "conced_kills", "team_kills", "team_damage", "suicides",
] as const;
export type Round = Record<(typeof metrics)[number], number> & {
  id: number;
  name: string;
  match: string;
  round: number;
  date: number;
  rank: number;
  rating: string;
  percentile: number;
};
export type Group = { class: string; side: string; rounds: Round[] };

export function useRounds<T>(url: string) {
  return useQuery<T[]>({
    queryKey: ["round-comparison", url],
    staleTime: 300000,
    retry: 2,
    retryDelay: 3000,
    queryFn: async ({ signal }) => {
      const response = await fetch(url, { signal, credentials: "omit" });
      if (!response.ok) throw Error("Comparison unavailable");
      const data = await response.json();
      if (!Array.isArray(data)) throw Error("Invalid round report");
      return data;
    },
  });
}

// IDs in the map report are local to that snapshot. Match only unique
// appearances using the same unrounded counters on both sides.
type Common = Pick<Round, "kills" | "enemy_damage" | "team_damage" | "team_kills" |
  "flag_captures" | "flag_touches" | "initial_touches" | "conced_kills" | "sentry_kills" | "suicides">;
export type ScoreRow = Common & {
  round_num: number;
  deaths_by_enemy: number;
  deaths_by_team: number;
};
export function roundKey(r: Round | ScoreRow) {
  const deaths = "deaths" in r ? r.deaths : r.deaths_by_enemy + r.deaths_by_team + r.suicides;
  return ["round" in r ? r.round : r.round_num, r.kills, deaths, r.enemy_damage,
    r.team_damage, r.team_kills, r.flag_captures, r.flag_touches, r.initial_touches,
    r.conced_kills, r.sentry_kills, r.suicides].join("-");
}

export function fillRatings(root: HTMLElement, map: string, match: string,
  rows: ScoreRow[], groups: Group[] | undefined, failed: boolean) {
  const scores = groups?.flatMap(g => g.rounds.filter(r => r.match === match).map(r => ({ r, g })));
  root.querySelectorAll<HTMLElement>("[data-nn-row]").forEach(cell => {
    const row = rows[Number(cell.dataset.nnRow)];
    const key = row && roundKey(row);
    const hits = scores?.filter(({ r }) => roundKey(r) === key);
    if (!hits || hits.length !== 1 || rows.filter(item => roundKey(item) === key).length !== 1) {
      cell.textContent = !scores && !failed ? "…" : "—";
      cell.title = !scores ? (failed ? "NN ratings unavailable" : "Loading NN rating") : "No unique qualifying round";
      return;
    }
    cell.removeAttribute("title");
    const { r, g } = hits[0];
    const link = document.createElement("a");
    link.href = "analytics.html?" + new URLSearchParams({ map, match, pick: key }) + "#rounds";
    link.className = "nn-round-meter";
    link.title = r.name + " · " + g.class + " · " + g.side + " · #" + r.rank + " of " +
      g.rounds.length + " · " + r.percentile + " percentile";
    link.setAttribute("aria-label", "Compare round " + r.round + ", NN " + r.rating + " out of 10. " + link.title);
    const value = Number(r.rating);
    link.dataset.tier = value >= 9.9 ? "gold" : value >= 9 ? "bright" : "normal";
    const meter = document.createElement("span");
    meter.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 5; i++) {
      const part = document.createElement("i");
      part.style.setProperty("--fill", Math.max(0, Math.min(100, (value - 2 * i) * 50)) + "%");
      meter.append(part);
    }
    link.append(meter, r.rating);
    cell.replaceChildren(link);
  });
}
