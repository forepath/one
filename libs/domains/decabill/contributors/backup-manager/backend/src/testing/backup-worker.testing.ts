/// <reference types="jest" />
import { BackupHostTasksService } from '../services/worker/backup-host-tasks.service';
import { BackupOverdueService } from '../services/worker/backup-overdue.service';
import { BackupQueueService } from '../services/worker/backup-queue.service';
import { BackupRemovalService } from '../services/worker/backup-removal.service';
import { BackupRestoreFollowerService } from '../services/worker/backup-restore-follower.service';
import { BackupRestoreResultsService } from '../services/worker/backup-restore-results.service';
import { BackupRunFollowerService } from '../services/worker/backup-run-follower.service';
import { BackupRunResultsService } from '../services/worker/backup-run-results.service';
import { BackupRunnerService } from '../services/worker/backup-runner.service';
import { BackupStartsService } from '../services/worker/backup-starts.service';
import { BackupStorageService } from '../services/worker/backup-storage.service';

export const NOW = new Date('2026-12-28T02:00:00Z');
export const ITEM = '11111111-1111-4111-8111-111111111111';
export const RUN = '22222222-2222-4222-8222-222222222222';
export const SNAPSHOT = 'a'.repeat(64);
export const b64 = (value: string): string => `:${Buffer.from(value).toString('base64')}`;
export const contents = { entireServer: true, paths: [], excludes: [], projects: [], volumes: [], applications: [] };
export const schedule = { frequency: 'daily', time: '02:00', timezone: 'UTC' };

export const status = (state: string, code: number | '-', extra: string[] = []): string =>
  [`@@run ${RUN} ${state} ${code}`, '', ...extra].join('\n');
export const FILES_LINE = `@snapshot ${b64('files')} ${b64(JSON.stringify({ snapshot_id: SNAPSHOT, total_bytes_processed: 10, data_added_packed: 4 }))}`;

type Mocks<Names extends string> = Record<Names, jest.Mock>;

/** The services of the worker with the rows and mocks that they work on. */
export interface BackupWorker {
  context(): object | null;
  plan: Record<'subscriptionItemId', string> & { nextRunAt: Date; overdueNotifiedAt: Date | null };
  target: object | null;
  run: Record<string, unknown>;
  set: { initialized: boolean };
  plans: Mocks<'listDue' | 'findById' | 'listEnabled' | 'advance' | 'update'>;
  targets: Mocks<'findById' | 'findDefault' | 'update' | 'pinHostKeys'>;
  sets: Mocks<
    | 'findById'
    | 'findCurrent'
    | 'listByItem'
    | 'create'
    | 'update'
    | 'retireOthers'
    | 'isItemBusy'
    | 'listCleaning'
    | 'listCleanupCandidates'
    | 'claimCleanup'
    | 'delete'
  >;
  runs: Mocks<
    | 'findOpenByPlan'
    | 'listByStatus'
    | 'findById'
    | 'create'
    | 'update'
    | 'pruneHistory'
    | 'transition'
    | 'listUsableBySets'
    | 'listDeletingBySet'
    | 'listLatestByPlans'
    | 'markDeleting'
    | 'markExpiredSafety'
    | 'deleteByIds'
    | 'detachUnusable'
  >;
  restores: Mocks<'listOpen' | 'transition'>;
  access: Mocks<'find' | 'assertOwnItem' | 'listServicesOf'>;
  host: Mocks<'run' | 'canReach'>;
  setup: Mocks<'probe' | 'install'>;
  events: Mocks<'runFinished' | 'restoreFinished' | 'reportOverdue'>;
  notices: Mocks<'signalStateChange'>;
  applications: Mocks<'findApplications'>;
  hostTasks: BackupHostTasksService;
  storage: BackupStorageService;
  queue: BackupQueueService;
  runResults: BackupRunResultsService;
  restoreResults: BackupRestoreResultsService;
  starts: BackupStartsService;
  runFollower: BackupRunFollowerService;
  restoreFollower: BackupRestoreFollowerService;
  removal: BackupRemovalService;
  overdue: BackupOverdueService;
  runner: BackupRunnerService;
}

/** All services of the worker on mocks of the tables and the server. */
export function createBackupWorker(
  options: { stdout?: string; plan?: object; target?: object | null; context?: object | null } = {},
): BackupWorker {
  const plan = {
    id: 'plan',
    userId: 'user',
    subscriptionId: 'sub',
    subscriptionItemId: ITEM,
    name: 'Nightly',
    enabled: true,
    targetId: null,
    mode: 'incremental',
    fullInterval: 'never',
    schedule,
    contents,
    retention: { daily: 7, weekly: 4, monthly: 3 },
    stopContainers: false,
    activeSince: new Date('2026-12-01'),
    overdueNotifiedAt: null,
    nextRunAt: NOW,
    ...options.plan,
  };
  const target =
    options.target === null
      ? null
      : {
          id: 'target',
          userId: 'user',
          name: 'Box',
          type: 'sftp',
          config: { host: 'h', username: 'u' },
          credentials: { password: 'secret-login' },
          createdAt: new Date('2026-12-01'),
          ...options.target,
        };
  const run: Record<string, unknown> = {
    id: RUN,
    userId: 'user',
    subscriptionId: 'sub',
    subscriptionItemId: ITEM,
    serviceName: 'srv',
    planId: 'plan',
    planName: 'Nightly',
    kind: 'backup',
    mode: plan.mode,
    status: 'running',
    setId: 'set',
    contents,
    stopContainers: false,
    queuedAt: NOW,
    startedAt: NOW,
    progress: 0,
  };
  const set = {
    id: 'set',
    userId: 'user',
    targetId: 'target',
    planId: 'plan',
    subscriptionItemId: ITEM,
    path: 'decabill-backups/x/set',
    password: 'set-password',
    initialized: false,
    retired: false,
    createdAt: NOW,
    lastCheckAt: null,
  };
  const context =
    options.context === null
      ? null
      : {
          item: { id: ITEM, suspendedAt: null },
          subscription: { id: 'sub' },
          ownerUserId: 'user',
          serviceName: 'srv',
          modules: {},
          ...options.context,
        };
  const plans = {
    listDue: jest.fn(async () => [plan]),
    findById: jest.fn(async () => plan),
    listEnabled: jest.fn(async () => [plan]),
    advance: jest.fn(async () => true),
    update: jest.fn(),
  };
  const targets = {
    findById: jest.fn(async () => target),
    findDefault: jest.fn(async () => target),
    update: jest.fn(),
    pinHostKeys: jest.fn(async () => true),
  };
  const sets = {
    findById: jest.fn(async () => set),
    findCurrent: jest.fn(async (): Promise<unknown> => null),
    listByItem: jest.fn(async (): Promise<unknown[]> => [set]),
    create: jest.fn(async (data: object) => ({ ...set, ...data })),
    update: jest.fn(),
    retireOthers: jest.fn(),
    isItemBusy: jest.fn(async () => false),
    listCleaning: jest.fn(async (): Promise<unknown[]> => []),
    listCleanupCandidates: jest.fn(async (): Promise<unknown[]> => []),
    claimCleanup: jest.fn(async () => true),
    delete: jest.fn(),
  };
  const runs = {
    findOpenByPlan: jest.fn(async (): Promise<unknown> => null),
    listByStatus: jest.fn(async (status: string): Promise<unknown[]> => (status === 'running' ? [run] : [])),
    findById: jest.fn(async (): Promise<unknown> => run),
    create: jest.fn(async (data: object) => data),
    update: jest.fn(),
    pruneHistory: jest.fn(),
    transition: jest.fn(async () => true),
    listUsableBySets: jest.fn(async (): Promise<unknown[]> => []),
    listDeletingBySet: jest.fn(async (): Promise<unknown[]> => []),
    listLatestByPlans: jest.fn(async () => new Map()),
    markDeleting: jest.fn(),
    markExpiredSafety: jest.fn(),
    deleteByIds: jest.fn(),
    detachUnusable: jest.fn(),
  };
  const restores = {
    listOpen: jest.fn(async (): Promise<unknown[]> => []),
    transition: jest.fn(async () => true),
  };
  const access = {
    find: jest.fn(async () => context),
    assertOwnItem: jest.fn(async () => context),
    listServicesOf: jest.fn(async () => []),
  };
  const host = {
    run: jest.fn(async (_item: unknown, _script: string, _options?: { input?: string }) => ({
      code: 0,
      stdout: options.stdout ?? '',
      stderr: '',
    })),
    canReach: jest.fn(async () => true),
  };
  const setup = { probe: jest.fn(async () => 'ready'), install: jest.fn(async () => true) };
  const events = { runFinished: jest.fn(), restoreFinished: jest.fn(), reportOverdue: jest.fn() };
  const notices = { signalStateChange: jest.fn() };
  const applications = { findApplications: jest.fn(async (): Promise<unknown> => null) };
  const hostTasks = new BackupHostTasksService(access as never, host as never, setup as never);
  const storage = new BackupStorageService(plans as never, targets as never, sets as never, access as never);
  const queue = new BackupQueueService(
    plans as never,
    runs as never,
    restores as never,
    access as never,
    storage,
    hostTasks,
  );
  const runResults = new BackupRunResultsService(
    plans as never,
    targets as never,
    sets as never,
    runs as never,
    events as never,
    notices as never,
  );
  const restoreResults = new BackupRestoreResultsService(restores as never, events as never);
  const starts = new BackupStartsService(
    targets as never,
    sets as never,
    runs as never,
    restores as never,
    access as never,
    storage,
    hostTasks,
    runResults,
    restoreResults,
    applications as never,
  );
  const runFollower = new BackupRunFollowerService(runs as never, access as never, hostTasks, runResults);
  const restoreFollower = new BackupRestoreFollowerService(
    runs as never,
    restores as never,
    access as never,
    hostTasks,
    restoreResults,
  );
  const removal = new BackupRemovalService(
    targets as never,
    sets as never,
    runs as never,
    restores as never,
    access as never,
    storage,
    hostTasks,
  );
  const overdue = new BackupOverdueService(
    plans as never,
    runs as never,
    access as never,
    storage,
    events as never,
    notices as never,
  );
  const runner = new BackupRunnerService(queue, runFollower, restoreFollower, starts, removal, overdue);

  return {
    context: () => context,
    plan,
    target,
    run,
    set,
    plans,
    targets,
    sets,
    runs,
    restores,
    access,
    host,
    setup,
    events,
    notices,
    applications,
    hostTasks,
    storage,
    queue,
    runResults,
    restoreResults,
    starts,
    runFollower,
    restoreFollower,
    removal,
    overdue,
    runner,
  };
}
