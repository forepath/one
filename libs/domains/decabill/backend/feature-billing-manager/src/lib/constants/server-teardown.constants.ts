const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
/** Wait after the n-th failed deletion of a server; the last value repeats (daily, until the server is gone). */
const SERVER_TEARDOWN_BACKOFF_MS: readonly number[] = [
  5 * MINUTE_MS,
  15 * MINUTE_MS,
  HOUR_MS,
  6 * HOUR_MS,
  24 * HOUR_MS,
];

/** Staff are notified when the first retry failed too, so a short provider outage stays quiet. */
export const SERVER_TEARDOWN_NOTIFY_ATTEMPT = 2;

/** Servers one run of the retry job handles at most. */
export const SERVER_TEARDOWN_RETRY_BATCH = 50;

/** A claimed server is picked up again after this time when the run that claimed it died. */
export const SERVER_TEARDOWN_CLAIM_MS = 15 * MINUTE_MS;

/** Stored length of the provider's error text. */
export const SERVER_TEARDOWN_ERROR_MAX_LENGTH = 500;

export function serverTeardownBackoffMs(attempts: number): number {
  const index = Math.min(Math.max(attempts, 1), SERVER_TEARDOWN_BACKOFF_MS.length) - 1;

  return SERVER_TEARDOWN_BACKOFF_MS[index];
}
