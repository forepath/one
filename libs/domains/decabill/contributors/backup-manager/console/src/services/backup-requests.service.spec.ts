import { TestBed } from '@angular/core/testing';

import type { BackupChange, BackupRequest } from '../types/backup-requests.types';
import { planForm, planInput } from '../utils/backup-plan-form.utils';

import { BackupManagerService } from './backup-manager.service';
import { BackupRequestsService } from './backup-requests.service';

const ITEM = { subscriptionId: 's', itemId: 'i' };
const PLAN = planInput(planForm(null));

describe('BackupRequestsService', () => {
  const sent = jest.fn();
  const backups = new Proxy(
    {},
    {
      get:
        (_target, name) =>
        (...args: unknown[]) =>
          sent(name, ...args),
    },
  );
  let requests: BackupRequestsService;

  beforeEach(() => {
    jest.resetAllMocks();
    TestBed.configureTestingModule({
      providers: [BackupRequestsService, { provide: BackupManagerService, useValue: backups }],
    });
    requests = TestBed.inject(BackupRequestsService);
  });

  it.each<[BackupRequest, unknown[]]>([
    [{ kind: 'overview', ...ITEM, admin: false }, ['getOverview', 's', 'i', false]],
    [{ kind: 'contentOptions', ...ITEM, admin: true }, ['getContentOptions', 's', 'i', true]],
    [{ kind: 'planTargets', userId: 'u', admin: true }, ['listTargets', true, 'u']],
    [{ kind: 'targets', userId: 'u', admin: false }, ['listTargets', false, 'u']],
    [{ kind: 'services', userId: 'u', admin: true }, ['listServices', true, 'u']],
    [{ kind: 'backups', query: { limit: 5 }, admin: true }, ['listBackups', { limit: 5 }, true]],
    [{ kind: 'restores', query: { limit: 5 }, admin: false }, ['listRestores', { limit: 5 }, false]],
    [{ kind: 'backup', id: 'b', admin: false }, ['getBackup', 'b', false]],
    [{ kind: 'restorable', id: 'b', admin: true }, ['getBackup', 'b', true]],
    [{ kind: 'restore', id: 'r', admin: false }, ['getRestore', 'r', false]],
    [{ kind: 'folder', backupId: 'b', path: '/etc', admin: false }, ['listFolder', 'b', '/etc', null, false]],
  ])('reads $kind', (request, call) => {
    requests.load(request);
    expect(sent.mock.calls).toEqual([call]);
  });

  it.each<[BackupChange, unknown[]]>([
    [{ kind: 'retrySetup', ...ITEM, admin: true }, ['retrySetup', 's', 'i', true]],
    [{ kind: 'savePlan', ...ITEM, planId: null, plan: PLAN, admin: false }, ['savePlan', 's', 'i', null, PLAN, false]],
    [{ kind: 'runPlan', ...ITEM, planId: 'p', admin: false }, ['runPlan', 's', 'i', 'p', false]],
    [{ kind: 'deletePlan', ...ITEM, planId: 'p', admin: false }, ['deletePlan', 's', 'i', 'p', false]],
    [{ kind: 'createRecoveryKit', ...ITEM, confirmation: {} }, ['createRecoveryKit', 's', 'i', {}]],
    [
      { kind: 'saveTarget', targetId: null, input: { name: 'T', type: 'ftp', config: {} }, admin: true },
      ['createTarget', { name: 'T', type: 'ftp', config: {} }, true],
    ],
    [
      { kind: 'saveTarget', targetId: 't', input: { name: 'T', config: {} }, admin: false },
      ['updateTarget', 't', { name: 'T', config: {} }, false],
    ],
    [{ kind: 'setDefaultTarget', targetId: 't', admin: false }, ['setDefaultTarget', 't', false]],
    [{ kind: 'deleteTarget', targetId: 't', admin: false }, ['deleteTarget', 't', false]],
    [{ kind: 'testTarget', targetId: 't', subscriptionItemId: 'i', admin: true }, ['testTarget', 't', 'i', true]],
    [{ kind: 'cancelBackup', backupId: 'b', admin: false }, ['cancelBackup', 'b', false]],
    [{ kind: 'deleteBackup', backupId: 'b', keepData: true, admin: false }, ['deleteBackup', 'b', true, false]],
    [
      { kind: 'startRestore', backupId: 'b', input: { scope: 'files' } as never, admin: true },
      ['startRestore', 'b', { scope: 'files' }, true],
    ],
    [{ kind: 'cancelRestore', restoreId: 'r', admin: false }, ['cancelRestore', 'r', false]],
  ])('sends $kind', (change, call) => {
    requests.change(change);
    expect(sent.mock.calls).toEqual([call]);
  });
});
