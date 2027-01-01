type TimeUnit = 'millisecond' | 'second' | 'minute' | 'hour' | 'day';

const UNITS: ReadonlyArray<readonly [TimeUnit, number]> = [
  ['day', 86_400_000],
  ['hour', 3_600_000],
  ['minute', 60_000],
  ['second', 1_000],
  ['millisecond', 1],
];

/** A time span in its largest unit, such as `5 min` or `2 days`. */
export function formatElapsedTime(ms: number | null, locale: string): string {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return '';

  const [unit, size] = UNITS.find(([, unitSize]) => ms >= unitSize) ?? UNITS[UNITS.length - 1];

  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit,
    unitDisplay: 'short',
    maximumFractionDigits: unit === 'second' || unit === 'hour' ? 1 : 0,
  }).format(ms / size);
}

/** How long ago something was, as a time span. */
export function formatAge(since: string | null, locale: string, now = Date.now()): string {
  return since === null ? '' : formatElapsedTime(Math.max(0, now - Date.parse(since)), locale);
}
