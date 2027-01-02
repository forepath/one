/** Soft cap on log payloads returned to clients. */
const MAX_LOG_PAYLOAD_CHARS = 256_000;
const DEFAULT_LOG_TAIL = 200;
const MAX_LOG_TAIL = 500;

/** Log output as lines, newest last, cut to the size budget. */
export function clipLogOutput(raw: string): { lines: string[]; truncated: boolean } {
  let payload = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const truncated = payload.length > MAX_LOG_PAYLOAD_CHARS;

  if (truncated) {
    payload = payload.slice(payload.length - MAX_LOG_PAYLOAD_CHARS);
    const firstNewline = payload.indexOf('\n');

    if (firstNewline >= 0 && firstNewline < payload.length - 1) payload = payload.slice(firstNewline + 1);
  }

  const lines = payload.split('\n').filter((line, index, all) => !(index === all.length - 1 && line === ''));

  return { lines, truncated };
}

export function normalizeLogTail(raw: number | undefined): number {
  if (raw == null || !Number.isFinite(raw)) {
    return DEFAULT_LOG_TAIL;
  }

  const rounded = Math.trunc(raw);

  if (rounded < 1) {
    return DEFAULT_LOG_TAIL;
  }

  return Math.min(rounded, MAX_LOG_TAIL);
}
