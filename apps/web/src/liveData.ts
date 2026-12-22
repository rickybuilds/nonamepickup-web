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
  function session(state: Live, match?: Match, index = 0) {
    if (match) seen.add(match.id);
    const id = state.match_id || match?.id;
    return {
      state,
      id,
      map: state.map || match?.map_name || "Pickup",
      // Keep server bookmarks working during a feed gap without merging distinct games.
      key: state.serverKey || (
        match?.serverKey &&
        !snapshots.some((s) => s.serverKey === match.serverKey) &&
        matches.filter((m) => m.serverKey === match.serverKey).length === 1
          ? match.serverKey
          : id || "snapshot-" + index
      ),
      scores: score(state, match),
      blue: side(state, "blue", match),
      red: side(state, "red", match),
    };
  }
  const snapshots = states.filter((s) => s.active !== false);
  const paired = new Map<Live, Match>();
  function pair(state: Live, match: Match) {
    paired.set(state, match);
    seen.add(match.id);
  }
  for (const state of snapshots) {
    const exact = matches.find((m) => m.id === state.match_id);
    if (exact) pair(state, exact);
  }
  function resolve(
    key: (s: Live) => string | undefined | null,
    field: (m: Match) => string | undefined | null,
  ) {
    const remaining = snapshots.filter((s) => !s.match_id && !paired.has(s));
    for (const state of remaining) {
      const value = key(state);
      if (!value || remaining.filter((s) => key(s) === value).length !== 1)
        continue;
      const options = matches.filter(
        (m) => !seen.has(m.id) && field(m) === value,
      );
      if (options.length !== 1) continue;
      const m = options[0];
      if (state.serverKey && m.serverKey && state.serverKey !== m.serverKey)
        continue;
      if (state.map && m.map_name && state.map !== m.map_name) continue;
      pair(state, m);
    }
  }
  resolve(
    (s) => s.serverKey,
    (m) => m.serverKey,
  );
  resolve(
    (s) => s.map,
    (m) => m.map_name,
  );
  const active = snapshots.map((s, i) => session(s, paired.get(s), i));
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
  return queue.filter((p) => {
    if (!p.id) return true;
    if (busy.has(p.id)) return false;
    busy.add(p.id);
    return true;
  });
}
export function watch(id?: string, server?: string) {
  return id
    ? "live.html?match=" + encodeURIComponent(id)
    : server
      ? "live.html?server=" + encodeURIComponent(server)
      : "live.html";
}
