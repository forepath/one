export function clampListLimit(limit: number | undefined, fallback: number, max: number): number {
  return limit == null || Number.isNaN(limit) ? fallback : Math.min(max, Math.max(1, limit));
}
