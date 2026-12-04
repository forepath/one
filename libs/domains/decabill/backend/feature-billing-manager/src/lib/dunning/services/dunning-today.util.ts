/** Today as ISO date (UTC), the day boundary of all dunning deadlines. */
export function todayIso(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}
