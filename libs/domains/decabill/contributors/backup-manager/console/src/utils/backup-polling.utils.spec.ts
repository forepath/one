import type { BackupValueName } from '../types/backup-requests.types';

import { needsPolling } from './backup-polling.utils';

describe('needsPolling', () => {
  it.each<[string, BackupValueName, object, boolean]>([
    ['tools are installed', 'overview', { toolsStatus: 'installing', plans: [] }, true],
    ['a plan runs', 'overview', { toolsStatus: 'ready', plans: [{ state: 'ok' }, { state: 'running' }] }, true],
    ['nothing happens', 'overview', { toolsStatus: 'ready', plans: [{ state: 'ok' }] }, false],
    ['a backup is queued', 'backups', { items: [{ status: 'queued' }] }, true],
    ['a backup is deleted', 'backups', { items: [{ status: 'succeeded', deleting: true }] }, true],
    ['all backups ended', 'backups', { items: [{ status: 'failed', deleting: false }] }, false],
    ['a restore waits', 'restores', { items: [{ status: 'waiting' }] }, true],
    ['all restores ended', 'restores', { items: [{ status: 'succeeded' }] }, false],
    ['the open backup runs', 'backup', { status: 'running' }, true],
    ['the open restore ended', 'restore', { status: 'warning' }, false],
    ['targets never change by themselves', 'targets', [], false],
  ])('%s', (_case, name, value, expected) => {
    expect(needsPolling(name, value as never)).toBe(expected);
  });
});
