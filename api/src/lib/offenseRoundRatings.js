"use strict";

// Positive weights total 100 for each supported class. Discipline is separate.
const discipline = { team_kills: -3, team_damage: -10, suicides: -5 };
const weights = new Map([
  ["scout", {
    initial_touches: 35, flag_touches: 30, flag_captures: 20, flag_time_seconds: 10,
    kills: 1, enemy_damage: 2, sentry_kills: 0, conced_kills: 2, ...discipline
  }],
  ["medic", {
    initial_touches: 10, flag_touches: 12, flag_captures: 8, flag_time_seconds: 5,
    kills: 20, enemy_damage: 20, sentry_kills: 20, conced_kills: 5, ...discipline
  }],
  ["spy", {
    initial_touches: 15, flag_touches: 15, flag_captures: 10, flag_time_seconds: 5,
    kills: 20, enemy_damage: 15, sentry_kills: 15, conced_kills: 5, ...discipline
  }]
]);

// In a supported round, time on other classes retains the NN v2 weights.
const fallback = {
  initial_touches: 10, flag_touches: 14, flag_captures: 6, flag_time_seconds: 3,
  kills: 22, enemy_damage: 12, sentry_kills: 8, conced_kills: 1, ...discipline,
  deaths: -4, kdr: 10, flag_carrier_kills: 8
};
const fields = Object.keys(fallback);

function baseline(rounds) {
  const stats = {};
  for (const field of fields) {
    const mean = rounds.reduce((sum, r) => sum + r[field], 0) / rounds.length;
    const variance = rounds.reduce((sum, r) => sum + (r[field] - mean) ** 2, 0) / rounds.length;
    stats[field] = { mean, sd: Math.sqrt(variance) };
  }
  return stats;
}

function score(round, primary, baselines) {
  const times = round.classTimes || [[primary, 1]];
  const total = times.reduce((sum, [, seconds]) => sum + seconds, 0);
  const mix = times.map(([name, seconds]) => ({
    share: seconds / total,
    weights: weights.get(name) || fallback,
    // A secondary class may not have four qualifying rounds on this map.
    stats: baselines.get(name) || baselines.get(primary)
  }));
  let value = 50;
  for (const field of fields) {
    let mean = 0, sd = 0, weight = 0;
    for (const part of mix) {
      mean += part.share * part.stats[field].mean;
      sd += part.share * part.stats[field].sd;
      weight += part.share * (part.weights[field] ?? 0);
    }
    if (sd > 0) value += weight * Math.max(-3, Math.min(3, (round[field] - mean) / sd));
  }
  return Math.round(value * 100) / 100;
}

function rankOffense(groups) {
  const eligible = groups.filter(g => g.side === "Offense" && weights.has(g.class));
  const baselines = new Map(eligible.map(g => [g.class, baseline(g.rounds)]));
  for (const group of eligible) {
    for (const round of group.rounds) round.nn = score(round, group.class, baselines);
    // Preserve the original NN ordering for equal scores.
    group.rounds.sort((a, b) => b.nn - a.nn || a.rank - b.rank);
    group.rounds.forEach((round, index) => { round.rank = index + 1; });
  }
}

module.exports = { rankOffense };
