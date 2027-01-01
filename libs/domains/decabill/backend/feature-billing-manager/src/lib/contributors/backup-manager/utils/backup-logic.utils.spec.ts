import type { BackupSchedule } from '../constants/backup-manager.constants';

import { backupErrorOfExit, parseBackupHostResult, parseBackupListing, parseHostKeys } from './backup-parse.utils';
import { selectExpiredBackups } from './backup-retention.utils';
import {
  isBackupOverdue,
  isNewFullSetDue,
  isValidTimezone,
  nextBackupRun,
  staggeredNightTime,
} from './backup-schedule.utils';

const RUN = '11111111-2222-4333-8444-555555555555';
const SNAP = 'b'.repeat(64);
const berlin = (schedule: Partial<BackupSchedule>): BackupSchedule => ({
  frequency: 'daily',
  time: '02:30',
  timezone: 'Europe/Berlin',
  ...schedule,
});
const next = (schedule: Partial<BackupSchedule>, after: string) =>
  nextBackupRun(berlin(schedule), new Date(after)).toISOString();
const line = (key: string, ...fields: string[]) =>
  `@${key}${fields.map((field) => ` :${Buffer.from(field).toString('base64')}`).join('')}`;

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

describe('backup retention', () => {
  const days = Array.from({ length: 120 }, (_, index) => ({
    id: String(index),
    finishedAt: new Date(Date.UTC(2026, 11, 28, 2) - index * 86_400_000),
  }));

  it('keeps the newest of the last days, weeks and months', () => {
    const expired = new Set(selectExpiredBackups(days, { daily: 7, weekly: 4, monthly: 3 }, 'UTC'));
    const kept = days.filter((day) => !expired.has(day.id)).map((day) => day.finishedAt.toISOString().slice(0, 10));

    expect(kept).toEqual([
      '2026-12-28',
      '2026-12-27',
      '2026-12-26',
      '2026-12-25',
      '2026-12-24',
      '2026-12-23',
      '2026-12-22',
      '2026-12-20',
      '2026-12-13',
      '2026-11-30',
      '2026-10-31',
    ]);
  });

  it('always keeps the newest backup', () => {
    expect(selectExpiredBackups(days.slice(0, 2), { daily: 0, weekly: 0, monthly: 0 }, 'UTC')).toEqual(['1']);
    expect(selectExpiredBackups([], { daily: 1, weekly: 0, monthly: 0 }, 'UTC')).toEqual([]);
  });

  it('keeps every backup of the last 24 hours', () => {
    const hours = [0, 4, 23, 25, 30].map((hour) => ({
      id: String(hour),
      finishedAt: new Date(Date.parse('2026-12-28T20:00:00Z') - hour * 3_600_000),
    }));

    expect(selectExpiredBackups(hours, { daily: 2, weekly: 0, monthly: 0 }, 'UTC')).toEqual(['25', '30']);
  });
});

describe('host reports', () => {
  it('reads a finished backup', () => {
    const summary = JSON.stringify({
      snapshot_id: SNAP,
      total_files_processed: 12,
      total_bytes_processed: 1000,
      data_added_packed: 400,
    });
    const result = parseBackupHostResult(
      [
        `@@run ${RUN} exited 0`,
        Buffer.from('ok\u001b[31m red\u0007').toString('base64'),
        `@@progress ${Buffer.from('{"percent_done":0.426}').toString('base64')}`,
        line('os', 'debian', '13', 'x86_64'),
        line('initialized', '1'),
        line('project', 'shop', '/opt/compose/shop', '/opt/compose/shop/compose.yaml', 'shop_db', '/srv/data\n/x/../y'),
        line('project', 'evil', '/etc', '', '', ''),
        line('project', 'evil2', '/usr/share/x', '', '', ''),
        line('volume', 'shop_db', '/var/lib/docker/volumes/shop_db/_data'),
        line('volume', '$(id)', '/x'),
        line('snapshot', 'dump', summary, 'postgres', 'shop-db-1', 'shop', 'shop-db-1.postgres'),
        line('snapshot', 'files', summary),
        line('snapshot', 'files', '{"snapshot_id":"x; reboot"}'),
        line('warning', 'dump_failed:db'),
        line('warning', 'made_up:x'),
      ].join('\n'),
      RUN,
    );

    expect(result).toMatchObject({
      state: 'exited',
      exitCode: 0,
      log: 'ok red',
      progress: 43,
      initialized: true,
      filesTotal: 12,
      bytesTotal: 2000,
      bytesAdded: 800,
      warnings: ['dump_failed:db'],
    });
    expect(result.snapshots).toHaveLength(2);
    // Compared before an import.
    expect(result.snapshots[0]).toMatchObject({ kind: 'dump', size: 1000 });
    expect(result.manifest.volumes).toEqual([{ name: 'shop_db', mountpoint: '/var/lib/docker/volumes/shop_db/_data' }]);
    expect(result.manifest.projects).toEqual([
      {
        name: 'shop',
        directory: '/opt/compose/shop',
        configFiles: ['/opt/compose/shop/compose.yaml'],
        volumes: ['shop_db'],
        binds: ['/srv/data'],
      },
    ]);
  });

  it('survives garbage', () => {
    expect(parseBackupHostResult(undefined, RUN).state).toBe('unknown');
    expect(parseBackupHostResult('@snapshot :%%%\n@@finished x', RUN).finishedCode).toBe(1);
    expect(backupErrorOfExit(23, 'backup_failed')).toBe('target_login_failed');
    expect(backupErrorOfExit(1, 'backup_failed')).toBe('backup_failed');
  });

  it('accepts only real host keys', () => {
    expect(parseHostKeys(`ssh-ed25519 ${'A'.repeat(68)}\nssh-ed25519 $(id)\nfoo bar`)).toEqual([
      `ssh-ed25519 ${'A'.repeat(68)}`,
    ]);
  });

  it('lists direct children, folders first', () => {
    const node = (path: string, type: string) =>
      JSON.stringify({ struct_type: 'node', path, type, size: 5, mtime: '2026-12-28T00:00:00Z' });
    const stdout = [
      '{"struct_type":"snapshot"}',
      node('/srv', 'dir'),
      node('/srv/b', 'file'),
      node('/srv/a', 'dir'),
      node('/srv/a/c', 'file'),
    ].join('\n');

    expect(parseBackupListing(stdout, '/srv', 10).entries.map((entry) => entry.name)).toEqual(['a', 'b']);
    expect(parseBackupListing(stdout, '/srv', 1).truncated).toBe(true);
  });
});
