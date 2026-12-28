import type { BackupRetention } from '../constants/backup-manager.constants';

const RECENT_MS = 24 * 60 * 60 * 1000;

export interface RetentionCandidate {
  id: string;
  finishedAt: Date;
}

/**
 * Backups to remove: everything from the 24 hours before the newest backup is kept (plans with several backups a day,
 * a manual one before a change), then the newest backup of each of the last n days, weeks (ISO) and months that have
 * one. Days follow the plan's time zone.
 */
export function selectExpiredBackups(
  candidates: readonly RetentionCandidate[],
  retention: BackupRetention,
  timezone: string,
): string[] {
  const sorted = [...candidates].sort((a, b) => b.finishedAt.getTime() - a.finishedAt.getTime());
  const recent = (sorted[0]?.finishedAt.getTime() ?? 0) - RECENT_MS;
  const keep = new Set(sorted.filter(({ finishedAt }) => finishedAt.getTime() > recent).map(({ id }) => id));
  const format = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const day = (date: Date) => format.format(date);
  const rules: Array<[number, (date: Date) => string]> = [
    [retention.daily, day],
    [retention.weekly, (date) => isoWeek(day(date))],
    [retention.monthly, (date) => day(date).slice(0, 7)],
  ];

  for (const [count, bucketOf] of rules) {
    const seen = new Set<string>();

    for (const candidate of sorted) {
      const bucket = bucketOf(candidate.finishedAt);

      if (seen.has(bucket)) continue;

      if (seen.size >= count) break;

      seen.add(bucket);
      keep.add(candidate.id);
    }
  }

  return sorted.filter((candidate) => !keep.has(candidate.id)).map((candidate) => candidate.id);
}

/** `YYYY-Www` of a `YYYY-MM-DD` day. */
function isoWeek(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);

  date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7));

  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((date.getTime() - yearStart) / 86_400_000 + 1) / 7);

  return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}
