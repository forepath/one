const MIN_WAIT_MS = 5_000;
const MAX_WAIT_MS = 30_000;

/** Between 5 seconds and a limit that grows to 30; spread, so that waiting messages do not all return at once. */
export function alertDeliveryWaitMs(waits: number): number {
  const longest = Math.min(MIN_WAIT_MS * 2 ** Math.min(waits + 1, 10), MAX_WAIT_MS);

  return Math.round(MIN_WAIT_MS + Math.random() * (longest - MIN_WAIT_MS));
}
