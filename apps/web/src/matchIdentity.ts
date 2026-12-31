export type Player = {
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
export const matchNormName = (name?: string) =>
  name?.toLowerCase().replace(/[^a-z0-9]/g, "") || "";
export function playerKeys(p: Player, stats?: Player) {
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
export function matchLinks(game: Game) {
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
  return { roster, links };
}

export function reportPlayerId(game: Game) {
  const { links } = matchLinks(game);
  return (key?: string, name?: string) => {
    const found = [...links].filter(([, row]) => key
      ? playerKeys(row).includes(key)
      : name && row.display_name === name);
    return found.length === 1 ? found[0][0].id : undefined;
  };
}
