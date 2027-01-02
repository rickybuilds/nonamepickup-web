// Read-only experiment. The official scorer and award storage never import this file.
type Round = {
  round_num: number;
  duration_seconds: number;
  offense_team: string;
  defense_team: string;
};
type Appearance = {
  round_num: number;
  team_name: string;
  player_key: string;
  class_times?: { class_name: string; seconds: number }[];
  kills: number;
  enemy_damage: number;
  deaths_by_enemy: number;
  deaths_by_team: number;
  suicides: number;
};
export type PreviewGame = {
  created_at: number;
  map_name: string;
  rounds?: Round[];
  round_player_stats?: Appearance[];
};
type Score = {
  player_key: string;
  rank: number;
  final_score: number;
  components: Record<string, number>;
  raw: { kills: number };
};
// Count followed by mean and population deviation for kills, damage and K/D.
export type Benchmarks = Record<string, number[]>;
export const monthOf = (time: number) =>
  new Date(time * 1000).toISOString().slice(0, 7);
const classes = new Set([
  "soldier",
  "engineer",
  "demoman",
  "hwguy",
  "medic",
  "scout",
  "spy",
  "sniper",
  "pyro",
]);
const weights = [22, 12, 10];
export function appearances(game: PreviewGame) {
  return (game.round_player_stats ?? []).flatMap((row) => {
    const round = game.rounds?.find((r) => r.round_num === row.round_num);
    if (
      !round ||
      round.duration_seconds < 300 ||
      round.offense_team === round.defense_team
    )
      return [];
    const side =
      row.team_name === round.offense_team
        ? "O"
        : row.team_name === round.defense_team
          ? "D"
          : "";
    const times = (row.class_times ?? []).filter(
      (t) => t.seconds > 0 && classes.has(t.class_name),
    );
    const recorded = times.reduce((sum, t) => sum + t.seconds, 0);
    if (!side) return [];
    const seconds = round.duration_seconds;
    const reliable = recorded >= seconds * 0.7 && recorded <= seconds + 2;
    const deaths = row.deaths_by_enemy + row.deaths_by_team + row.suicides;
    const values = [
      (row.kills * 900) / seconds,
      (row.enemy_damage * 900) / seconds,
      Math.min(5, row.kills / Math.max(1, deaths)),
    ];
    if (!values.every(Number.isFinite)) return [];
    return [
      {
        key: row.player_key,
        round: row.round_num,
        side,
        seconds,
        values,
        recorded,
        times: reliable ? times : [{ class_name: "unknown", seconds }],
      },
    ];
  });
}

export function previewScores<T extends Score>(
  game: PreviewGame,
  players: T[],
  benchmarks: Benchmarks,
  fullAdjustment = false,
  limitOffense = true,
) {
  if (
    !players.length ||
    new Set(players.map((p) => p.player_key)).size !== players.length
  )
    return null;
  const rows = appearances(game);
  const scored = [];
  for (const p of players) {
    const played = rows.filter((r) => r.key === p.player_key);
    // Avoid changing the winner on incomplete data or comparing substitutes to full matches.
    if (
      !game.rounds?.length ||
      played.length !== game.rounds.length ||
      new Set(played.map((r) => r.round)).size !== played.length
    )
      return null;
    let total = 0,
      seconds = 0;
    const details = [];
    for (const r of played) {
      const peers = r.times.map((t) => {
        const group = r.side + "/" + t.class_name;
        const keys = [game.map_name + "/" + group, group, r.side];
        const key = keys.find((k) => benchmarks[k]);
        return {
          key,
          stats: key ? benchmarks[key] : undefined,
          share: t.class_name === "unknown" ? 1 : t.seconds / r.recorded,
        };
      });
      if (peers.some((peer) => !peer.stats)) return null;
      // For switches, compare the round total once against time-weighted expectations.
      const metrics = weights.map((weight, i) => {
        const mean = peers.reduce(
          (v, t) => v + t.share * t.stats![1 + i * 2],
          0,
        );
        // A nearly constant Scout stat can turn two kills into a three-sigma
        // performance. Bound each offensive class's scale before mixing classes.
        const column = 2 + i * 2;
        const minimum = limitOffense && r.side === "O" ? (benchmarks.O?.[column] ?? 0) / 2 : 0;
        const sd = peers.reduce(
          (v, t) => v + t.share * Math.max(t.stats![column], minimum), 0,
        );
        const z = sd > 0 ? (r.values[i] - mean) / sd : 0;
        return {
          actual: r.values[i],
          mean,
          z,
          points: weight * Math.max(-3, Math.min(3, z)),
        };
      });
      const combat = metrics.reduce((sum, field) => sum + field.points, 0);
      total += combat * r.seconds;
      seconds += r.seconds;
      details.push({
        round: r.round,
        side: r.side,
        combat,
        metrics,
        peers: peers.map((t) => ({
          key: t.key!,
          count: t.stats![0],
          share: t.share,
        })),
        primary: [...r.times].sort((a, b) => b.seconds - a.seconds)[0]
          .class_name,
      });
    }
    const combat = fullAdjustment
      ? total / seconds
      : 0.3 * p.components.combat + (0.7 * total) / seconds;
    const score = p.final_score + combat - p.components.combat;
    scored.push({ p, score, combat, details });
  }
  return scored.sort(
    (a, b) =>
      b.score - a.score ||
      b.combat - a.combat ||
      b.p.components.objective - a.p.components.objective ||
      b.p.components.penalty - a.p.components.penalty ||
      b.p.raw.kills - a.p.raw.kills ||
      a.p.player_key.localeCompare(b.p.player_key),
  );
}
