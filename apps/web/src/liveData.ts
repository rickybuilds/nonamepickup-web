import type { Live, Match, Player } from "./feeds";
export function score(live: Live, match?: Match) {
  const blue = live.score_blue ?? live.blue_score;
  const red = live.score_red ?? live.red_score;
  if (blue != null || red != null) return [blue, red];
  const half = live.halfScores?.[0];
  if (live.currentScore != null && Number(live.round) === 1)
    return [live.currentScore, 0];
  if (live.currentScore != null && Number(live.round) === 2) {
    const first =
      half && (half.blue != null || half.red != null)
        ? Math.max(half.blue ?? 0, half.red ?? 0)
        : match?.score_blue;
    return [first, live.currentScore];
  }
  return [match?.score_blue, match?.score_red];
}

function players(rows: Live["players"]): Player[] {
  if (!Array.isArray(rows)) return [];
  return rows.filter(Boolean).map((p) =>
    typeof p === "string"
      ? { name: p, id: "" }
      : {
          id: String(p.id || p.discord_id || p.player_id || ""),
          name: p.name || p.player || p.display_name || "Unknown player",
        },
  );
}
function side(state: Live, team: "blue" | "red", match?: Match) {
  const key = team === "blue" ? "team1" : "team2",
    field = team === "blue" ? "blueTeam" : "redTeam";
  return players(
    [
      state[field],
      state[key],
      state[team],
      state.rosters?.[team],
      state.rosters?.[key],
      state.teams?.[team],
      state.teams?.[key],
      match?.[field],
    ].find((v) => Array.isArray(v) && v.length),
  );
}
export function sessions(states: Live[], matches: Match[]) {
  const seen = new Set<string>();
  function session(state: Live, match?: Match) {
    if (match) seen.add(match.id);
    const id = state.match_id || match?.id;
    return {
      state,
      id,
      map: state.map || match?.map_name || "Pickup",
      key: state.serverKey || id || state.map || "current",
      scores: score(state, match),
      blue: side(state, "blue", match),
      red: side(state, "red", match),
    };
  }
  const active = states
    .filter((s) => s.active !== false)
    .map((s) => {
      const sameMap = matches.filter(
        (m) => m.map_name === s.map && !seen.has(m.id),
      );
      return session(
        s,
        s.match_id
          ? matches.find((m) => m.id === s.match_id)
          : sameMap.length === 1
            ? sameMap[0]
            : undefined,
      );
    });
  return [
    ...active,
    ...matches.filter((m) => !seen.has(m.id)).map((m) => session({}, m)),
  ];
}
export function waiting(
  queue: Player[],
  live: ReturnType<typeof sessions>,
  matches: Match[] = [],
) {
  const busy = new Set(
    [
      ...live.flatMap((g) => [
        ...g.blue,
        ...g.red,
        ...players(g.state.players),
      ]),
      ...matches.flatMap((m) => [...(m.blueTeam ?? []), ...(m.redTeam ?? [])]),
    ]
      .map((p) => p.id)
      .filter(Boolean),
  );
  return queue.filter((p) => !busy.has(p.id));
}
export function watch(id?: string) {
  return id ? "live.html?match=" + encodeURIComponent(id) : "live.html";
}
