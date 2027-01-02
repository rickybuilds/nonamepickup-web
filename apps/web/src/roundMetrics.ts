const defensiveClasses = new Set(["soldier", "demoman", "engineer", "hwguy"]);
const flagRecords = new Set(["caps", "flag_time", "touches", "initial_touches"]);

export function showRoundMetric(name: string, metric: string) {
  if (!name) return true;
  if (metric === "conc_jumps") return name === "medic" || name === "scout";
  return !defensiveClasses.has(name) || !flagRecords.has(metric);
}
