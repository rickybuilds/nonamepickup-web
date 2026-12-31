const medals = import.meta.glob<string>(
  "../../../assets/images/icons/webp/nn-rank-*.webp",
  { eager: true, import: "default" },
);

export function eloBand(elo: number) {
  const limits = [300, 720, 1050, 1390, 1640, 2000, 2460, 2730, 3010, 3200, 3599];
  const band = limits.findIndex(max => elo <= max);
  return band < 0 ? "S" : band === 0 ? "NR" : String(band);
}
export function rankMedal(rank?: number | null) {
  return medals[`../../../assets/images/icons/webp/nn-rank-${rank}.webp`];
}
