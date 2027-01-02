import type { BackupSchedule } from '../types/backup-model.types';

import {
  isBackupOverdue,
  isNewFullSetDue,
  isValidTimezone,
  nextBackupRun,
  staggeredNightTime,
} from './backup-schedule.utils';

const RUN = '11111111-2222-4333-8444-555555555555';
const berlin = (schedule: Partial<BackupSchedule>): BackupSchedule => ({
  frequency: 'daily',
  time: '02:30',
  timezone: 'Europe/Berlin',
  ...schedule,
});
const next = (schedule: Partial<BackupSchedule>, after: string) =>
  nextBackupRun(berlin(schedule), new Date(after)).toISOString();

describe('backup schedule', () => {
  it('finds the next start in the plan time zone', () => {
    expect(next({}, '2026-12-28T00:00:00Z')).toBe('2026-12-28T01:30:00.000Z');
    expect(next({}, '2026-12-28T01:30:00Z')).toBe('2026-12-29T01:30:00.000Z');
    expect(next({ frequency: 'weekly', weekday: 7 }, '2026-12-28T00:00:00Z')).toBe('2027-01-03T01:30:00.000Z');
    expect(next({ frequency: 'monthly', dayOfMonth: 28 }, '2026-12-28T12:00:00Z')).toBe('2027-01-28T01:30:00.000Z');
    expect(next({ frequency: 'hourly', everyHours: 6, time: '00:15' }, '2026-12-28T12:00:00Z')).toBe(
      '2026-12-28T17:15:00.000Z',
    );
  });

  it('handles the clock changes', () => {
    // 02:30 does not exist on 2027-03-28 and exists twice on 2027-10-31.
    expect(next({}, '2027-03-27T12:00:00Z')).toBe('2027-03-28T01:30:00.000Z');
    expect(next({}, '2027-03-28T12:00:00Z')).toBe('2027-03-29T00:30:00.000Z');
    expect(['2027-10-31T00:30:00.000Z', '2027-10-31T01:30:00.000Z']).toContain(next({}, '2027-10-30T12:00:00Z'));
    expect(next({}, '2027-10-31T02:00:00Z')).toBe('2027-11-01T01:30:00.000Z');
  });

  it('knows time zones, overdue backups and due full sets', () => {
    expect(isValidTimezone('Europe/Berlin')).toBe(true);
    expect(isValidTimezone('Mars/Base')).toBe(false);

    const at = new Date('2026-12-20T00:00:00Z');

    expect(isBackupOverdue(berlin({}), at, new Date('2026-12-21T23:00:00Z'))).toBe(false);
    expect(isBackupOverdue(berlin({}), at, new Date('2026-12-22T01:00:00Z'))).toBe(true);
    expect(isNewFullSetDue('never', at, new Date('2036-01-01T00:00:00Z'))).toBe(false);
    expect(isNewFullSetDue('weekly', at, new Date('2026-12-26T23:30:00Z'))).toBe(true);
    expect(staggeredNightTime(RUN)).toMatch(/^0[1-4]:[0-5]\d$/);
  });
});
