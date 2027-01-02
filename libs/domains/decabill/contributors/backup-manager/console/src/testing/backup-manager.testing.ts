import type { EnvironmentProviders, Provider } from '@angular/core';
import { provideRouter } from '@angular/router';
import {
  HAS_ACCOUNT_PASSWORD,
  SECOND_FACTOR,
  type SecondFactorApi,
  type SecondFactorChallenge,
} from '@forepath/decabill/frontend/util-contributor-host';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';
import { provideEffects } from '@ngrx/effects';
import { provideStore } from '@ngrx/store';

import { BACKUP_MANAGER_STATE } from '../constants/backup-manager-state.constants';
import { BackupManagerService } from '../services/backup-manager.service';
import type {
  Backup,
  BackupDetail,
  BackupPlan,
  BackupRestore,
  BackupServiceOverview,
  BackupTarget,
} from '../types/backup-manager.types';
import { planForm, planInput } from '../utils/backup-plan-form.utils';

export const PLAN: BackupPlan = {
  ...planInput({ ...planForm(null), name: 'Nightly' }),
  id: 'plan-1',
  subscriptionId: 'sub-1',
  subscriptionItemId: 'item-1',
  effectiveTargetId: 'target-1',
  effectiveTargetName: 'Storage',
  state: 'ok',
  nextRunAt: null,
  lastRunAt: null,
  lastSuccessAt: null,
  lastError: null,
};

export const OVERVIEW: BackupServiceOverview = {
  userId: 'user-1',
  subscriptionId: 'sub-1',
  subscriptionItemId: 'item-1',
  serviceName: 'web-1',
  hasTarget: true,
  toolsStatus: 'ready',
  containerManager: false,
  applicationStore: false,
  suspended: false,
  plans: [PLAN],
};

export const TARGET: BackupTarget = {
  id: 'target-1',
  userId: 'user-1',
  name: 'Storage',
  type: 'ftp',
  config: { host: 'ftp.example.com', username: 'u' },
  storedCredentials: ['password'],
  unencrypted: true,
  hostKeyFingerprints: [],
  isDefault: true,
  status: 'unverified',
  lastVerifiedAt: null,
  lastError: null,
  planCount: 1,
  backupCount: 0,
  createdAt: '2026-12-28T00:00:00.000Z',
};

export const BACKUP: Backup = {
  id: 'run-1',
  userId: 'user-1',
  subscriptionId: 'sub-1',
  subscriptionItemId: 'item-1',
  serviceName: 'web-1',
  serviceAvailable: true,
  planId: 'plan-1',
  planName: 'Nightly',
  targetId: 'target-1',
  targetName: 'Storage',
  kind: 'backup',
  trigger: 'schedule',
  mode: 'incremental',
  status: 'succeeded',
  contents: { entireServer: true, paths: [], excludes: [], projects: [], volumes: [], applications: [] },
  filesTotal: 10,
  bytesTotal: 2048,
  bytesAdded: 1024,
  progress: null,
  warnings: [],
  error: null,
  deleting: false,
  queuedAt: '2026-12-28T02:00:00.000Z',
  startedAt: '2026-12-28T02:00:10.000Z',
  finishedAt: '2026-12-28T02:05:00.000Z',
};

export const BACKUP_DETAIL: BackupDetail = {
  ...BACKUP,
  log: null,
  system: null,
  containersStopped: false,
  pausedSeconds: null,
  projects: [{ name: 'shop', volumes: ['shop_db'] }],
  volumes: ['shop_db'],
  volumeLabels: {},
  looseContainers: [],
  dumps: [{ id: 'dump-1', engine: 'postgres', container: 'db', project: 'shop', file: 'db.sql.gz' }],
};

export const RESTORE: BackupRestore = {
  id: 'restore-1',
  runId: 'run-1',
  subscriptionId: 'sub-1',
  subscriptionItemId: 'item-1',
  serviceName: 'web-1',
  sourceServiceName: null,
  selection: { scope: 'files', entries: ['/etc'], folder: null, importDatabases: true, overwrite: false },
  safetyRunId: null,
  status: 'succeeded',
  warnings: [],
  error: null,
  log: null,
  queuedAt: '2026-12-28T03:00:00.000Z',
  startedAt: '2026-12-28T03:00:10.000Z',
  finishedAt: '2026-12-28T03:01:00.000Z',
};

/** A failure with a `challenge` asks for a second factor. A test that shows the prompt brings its own component. */
export const SECOND_FACTOR_STUB: SecondFactorApi = {
  component: class {},
  readChallenge: (error) => (error as { challenge?: SecondFactorChallenge } | null)?.challenge ?? null,
  isCodeComplete: (_method, code) => code.length === 6,
  normalizeCode: (_method, code) => code.toUpperCase(),
};

export const createNotify = (): Record<'success' | 'info' | 'warning' | 'error', jest.Mock> => ({
  success: jest.fn(),
  info: jest.fn(),
  warning: jest.fn(),
  error: jest.fn(),
});

/** The real state of the add-on. Only the requests to the server and the services of the console are replaced. */
export function provideBackupManagerTesting(
  mocks: {
    backups?: Record<string, jest.Mock>;
    notify?: object;
    secondFactor?: Partial<SecondFactorApi>;
    hasPassword?: boolean;
  } = {},
): (Provider | EnvironmentProviders)[] {
  return [
    provideRouter([]),
    provideStore(),
    provideEffects(),
    ...BACKUP_MANAGER_STATE,
    { provide: BackupManagerService, useValue: mocks.backups ?? {} },
    { provide: NOTIFY, useValue: mocks.notify ?? createNotify() },
    { provide: SECOND_FACTOR, useValue: { ...SECOND_FACTOR_STUB, ...mocks.secondFactor } },
    { provide: HAS_ACCOUNT_PASSWORD, useValue: mocks.hasPassword ?? true },
  ];
}

/** Also finds what a dialog shows outside of the component. */
export const findByTestId = (id: string): HTMLElement | null => document.querySelector(`[data-testid="${id}"]`);
