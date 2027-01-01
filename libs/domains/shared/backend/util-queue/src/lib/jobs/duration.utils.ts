/** `'30s'`, `'5m'`, `'1h'`, `'14d'`, `'250ms'` or milliseconds as a number. */
export type Duration = number | `${number}${'ms' | 's' | 'm' | 'h' | 'd'}`;

const UNIT_MS: Record<string, number> = { ms: 1, s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 };

/** Milliseconds of a duration text, or undefined when it cannot be read. A bare number means milliseconds. */
export function parseDurationMs(raw: string): number | undefined {
  const match = /^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)?$/i.exec(raw.trim());

  if (!match) {
    return undefined;
  }

  return Math.trunc(parseFloat(match[1]) * UNIT_MS[(match[2] ?? 'ms').toLowerCase()]);
}

/** Milliseconds of a duration written in code; a typo is an error at startup. */
export function toMs(duration: Duration): number {
  const ms = typeof duration === 'number' ? duration : parseDurationMs(duration);

  if (ms === undefined || !Number.isFinite(ms) || ms < 0) {
    throw new Error(`Invalid duration "${duration}"`);
  }

  return ms;
}
