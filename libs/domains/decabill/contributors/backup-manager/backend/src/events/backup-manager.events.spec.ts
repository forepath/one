import { checkEventData } from '@forepath/shared/backend/util-contributors';

import { BACKUP_EVENTS } from './backup-manager.events';

const ID = '0b3ff3a8-3ae0-4f0c-9a51-7d2f6b0c1a01';
const SERVICE = { subscriptionId: ID, itemId: ID, serviceName: 'srv' };
const BACKUP = {
  ...SERVICE,
  backupId: ID,
  planId: ID,
  planName: 'Nightly',
  targetName: null,
  kind: 'backup',
  mode: 'incremental',
  status: 'failed',
  bytesTotal: null,
  bytesAdded: 5,
  errorCode: 'target_unreachable',
};
const RESTORE = { ...SERVICE, restoreId: ID, backupId: ID, scope: 'files', status: 'succeeded', errorCode: null };
const byType = new Map(BACKUP_EVENTS.map((entry) => [entry.type as string, entry]));

describe('events of Backups', () => {
  it('keep the names that webhooks are subscribed to', () => {
    expect([...byType.keys()]).toEqual([
      'backup.completed',
      'backup.failed',
      'backup.overdue',
      'backup_restore.completed',
      'backup_restore.failed',
      'backup_target.missing',
    ]);
    expect(BACKUP_EVENTS.every(({ webhook, scope }) => webhook === true && scope === 'backups:read')).toBe(true);
  });

  it.each([
    ['backup.completed', BACKUP],
    ['backup.failed', BACKUP],
    ['backup.overdue', { ...SERVICE, planId: ID, planName: 'Nightly', lastSuccessAt: null }],
    ['backup_restore.completed', RESTORE],
    ['backup_restore.failed', RESTORE],
    ['backup_target.missing', SERVICE],
  ])('%s sends names, sizes and codes, and nothing else', (type, data) => {
    expect(checkEventData(byType.get(type) as never, { ...data, password: 'x' })).toEqual({ data, problems: [] });
  });

  it('a backup that works again ends the problem of its plan without a message', () => {
    const notice = (type: string) => byType.get(type)?.notice as unknown as Record<string, (data: object) => unknown>;
    const key = notice('backup.failed')['resolveKey'](BACKUP);

    expect(key).toBe(`backup.problem:${ID}`);
    expect(notice('backup.overdue')['resolveKey']({ planId: ID })).toBe(key);
    expect(notice('backup.completed')['resolves'](BACKUP)).toBe(key);
    expect(notice('backup.completed')['severity'](BACKUP)).toBeNull();
  });

  it('send emails about problems of plans, with the same texts in both languages', () => {
    const emails = BACKUP_EVENTS.flatMap(({ type, email }) => (email ? [{ type, email }] : []));

    expect(emails.map(({ type, email }) => [type, email.template, email.routing])).toEqual([
      ['backup.failed', 'backup-failed', 'service'],
      ['backup.overdue', 'backup-overdue', 'service'],
    ]);

    for (const { email } of emails) {
      expect(Object.keys(email.messages.en ?? {})).toEqual(Object.keys(email.messages.de ?? {}));
    }
  });
});
