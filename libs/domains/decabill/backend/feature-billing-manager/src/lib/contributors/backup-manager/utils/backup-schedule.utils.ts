import type { BackupFullInterval, BackupSchedule } from '../constants/backup-manager.constants';

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

interface LocalParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

export function isValidTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });

    return true;
  } catch {
    return false;
  }
}

function localParts(date: Date, timezone: string): LocalParts {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
  }).formatToParts(date);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);

  return {
    year: value('year'),
    month: value('month'),
    day: value('day'),
    hour: value('hour'),
    minute: value('minute'),
  };
}

/** Instant of a wall clock time; a time skipped by the switch to summer time moves behind the gap. */
function instantOf(parts: LocalParts, timezone: string): Date {
  const wanted = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
  let guess = wanted;
  let latest = 0;

  for (let i = 0; i < 3; i++) {
    const actual = localParts(new Date(guess), timezone);
    const diff = wanted - Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute);

    if (diff === 0) return new Date(guess);

    // In the gap the guesses alternate around it: the later one lies behind it.
    if (i > 0) latest = Math.max(latest, guess);

    guess += diff;
  }

  return new Date(Math.max(latest, guess));
}

/** First start strictly after `after`. */
export function nextBackupRun(schedule: BackupSchedule, after: Date): Date {
  const [hour, minute] = schedule.time.split(':').map(Number);

  if (schedule.frequency === 'hourly') {
    const step = schedule.everyHours ?? 1;
    // Whole-minute offsets exist (e.g. India): walk in minutes from the next full minute, at most a day plus the gap.
    let candidate = Math.floor(after.getTime() / MINUTE_MS) * MINUTE_MS + MINUTE_MS;

    for (let i = 0; i < 26 * 60; i++, candidate += MINUTE_MS) {
      const parts = localParts(new Date(candidate), schedule.timezone);

      if (parts.minute === minute && parts.hour % step === 0) return new Date(candidate);
    }
  }

  const today = localParts(after, schedule.timezone);

  for (let offset = 0; offset <= 62; offset++) {
    const day = new Date(Date.UTC(today.year, today.month - 1, today.day) + offset * DAY_MS);
    const weekday = day.getUTCDay() === 0 ? 7 : day.getUTCDay();

    if (schedule.frequency === 'weekly' && weekday !== (schedule.weekday ?? 1)) continue;

    if (schedule.frequency === 'monthly' && day.getUTCDate() !== (schedule.dayOfMonth ?? 1)) continue;

    const instant = instantOf(
      { year: day.getUTCFullYear(), month: day.getUTCMonth() + 1, day: day.getUTCDate(), hour, minute },
      schedule.timezone,
    );

    if (instant.getTime() > after.getTime()) return instant;
  }

  throw new Error('No next run for this schedule');
}

/** Longest regular distance between two starts (for the overdue check). */
export function backupPeriodMs(schedule: BackupSchedule): number {
  switch (schedule.frequency) {
    case 'hourly':
      return (schedule.everyHours ?? 1) * 60 * MINUTE_MS;
    case 'daily':
      return DAY_MS;
    case 'weekly':
      return 7 * DAY_MS;
    default:
      return 31 * DAY_MS;
  }
}

/** No usable backup for two periods, at least a day, counted from the last usable one (or the plan's start). */
export function isBackupOverdue(schedule: BackupSchedule, lastUsableOrStart: Date, now: Date): boolean {
  return now.getTime() - lastUsableOrStart.getTime() > Math.max(DAY_MS, 2 * backupPeriodMs(schedule));
}

/** Whether an incremental plan is due for a new full set. */
export function isNewFullSetDue(interval: BackupFullInterval, setCreatedAt: Date, now: Date): boolean {
  const days = { never: Infinity, weekly: 7, monthly: 30, quarterly: 91 }[interval];

  // A little early on purpose: a run that starts minutes sooner than last time must not skip a whole period.
  return now.getTime() - setCreatedAt.getTime() >= days * DAY_MS - 60 * MINUTE_MS;
}

/** Stable start between 01:00 and 04:59, spread over the services. */
export function staggeredNightTime(itemId: string): string {
  const minutes = Number.parseInt(itemId.replace(/-/g, '').slice(0, 8), 16) % 240;

  return `${String(1 + Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}
