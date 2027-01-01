import { BACKUP_USABLE_STATUSES } from '../constants/backup-manager.constants';

import { BackupRunnerService } from './backup-runner.service';

const NOW = new Date('2026-12-28T02:00:00Z');
const ITEM = '11111111-1111-4111-8111-111111111111';
const RUN = '22222222-2222-4222-8222-222222222222';
const SNAPSHOT = 'a'.repeat(64);
const b64 = (value: string) => `:${Buffer.from(value).toString('base64')}`;
const contents = { entireServer: true, paths: [], excludes: [], projects: [], volumes: [], applications: [] };
const schedule = { frequency: 'daily', time: '02:00', timezone: 'UTC' };

function build(options: { stdout?: string; plan?: object; target?: object | null; context?: object | null } = {}) {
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
    findDue: jest.fn(async () => [plan]),
    findById: jest.fn(async () => plan),
    findEnabled: jest.fn(async () => [plan]),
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
    findByItem: jest.fn(async (): Promise<unknown[]> => [set]),
    create: jest.fn(async (data: object) => ({ ...set, ...data })),
    update: jest.fn(),
    retireOthers: jest.fn(),
    isItemBusy: jest.fn(async () => false),
    findCleaning: jest.fn(async (): Promise<unknown[]> => []),
    findCleanupCandidates: jest.fn(async (): Promise<unknown[]> => []),
    claimCleanup: jest.fn(async () => true),
    delete: jest.fn(),
  };
  const runs = {
    findOpenByPlan: jest.fn(async (): Promise<unknown> => null),
    findByStatus: jest.fn(async (status: string): Promise<unknown[]> => (status === 'running' ? [run] : [])),
    findById: jest.fn(async (): Promise<unknown> => run),
    create: jest.fn(async (data: object) => data),
    update: jest.fn(),
    transition: jest.fn(async () => true),
    findUsableBySets: jest.fn(async (): Promise<unknown[]> => []),
    findDeletingBySet: jest.fn(async (): Promise<unknown[]> => []),
    findLatestByPlans: jest.fn(async () => new Map()),
    markDeleting: jest.fn(),
    markExpiredSafety: jest.fn(),
    deleteByIds: jest.fn(),
    detachUnusable: jest.fn(),
  };
  const restores = {
    findOpen: jest.fn(async (): Promise<unknown[]> => []),
    transition: jest.fn(async () => true),
  };
  const access = {
    find: jest.fn(async () => context),
    assertOwnItem: jest.fn(async () => context),
    servicesOf: jest.fn(async () => []),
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
  const events = { runFinished: jest.fn(), restoreFinished: jest.fn(), overdue: jest.fn() };
  const service = new BackupRunnerService(
    plans as never,
    targets as never,
    sets as never,
    runs as never,
    restores as never,
    access as never,
    host as never,
    setup as never,
    events as never,
  );

  return { service, plan, target, run, set, plans, targets, sets, runs, restores, access, host, events };
}

const status = (state: string, code: number | '-', extra: string[] = []) =>
  [`@@run ${RUN} ${state} ${code}`, '', ...extra].join('\n');
const files = `@snapshot ${b64('files')} ${b64(JSON.stringify({ snapshot_id: SNAPSHOT, total_bytes_processed: 10, data_added_packed: 4 }))}`;

describe('BackupRunnerService', () => {
  it('takes the longest pause of a plan over into its backups', async () => {
    const { service, runs, plan } = build();

    await service.queueDue(NOW);
    Object.assign(plan, { pauseContainers: true, maxPauseSeconds: 90 });
    await service.queueDue(NOW);

    expect(runs.create).toHaveBeenNthCalledWith(1, expect.objectContaining({ pauseSeconds: null }));
    expect(runs.create).toHaveBeenNthCalledWith(2, expect.objectContaining({ pauseSeconds: 90 }));
  });

  it('queues a due plan once and moves its next start on', async () => {
    const { service, runs, plans } = build();

    await service.queueDue(NOW);

    expect(plans.advance).toHaveBeenCalledWith(expect.anything(), new Date('2026-12-29T02:00:00Z'));
    expect(runs.create).toHaveBeenCalledWith(expect.objectContaining({ trigger: 'schedule', status: 'queued' }));

    plans.advance.mockResolvedValue(false);
    await service.queueDue(NOW);
    expect(runs.create).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['no target', { target: null }],
    ['a target of another customer', { target: { userId: 'other' } }],
    ['a suspended service', { context: { item: { id: ITEM, suspendedAt: NOW } } }],
    ['no service', { context: null }],
  ])('only waits with %s', async (_name, options) => {
    const { service, runs, plans } = build(options);

    await service.queueDue(NOW);

    expect(plans.advance).toHaveBeenCalled();
    expect(runs.create).not.toHaveBeenCalled();
  });

  it('starts one task per server and passes credentials over stdin only', async () => {
    const { service, runs, run, host, sets } = build();

    run['status'] = 'queued';
    run['setId'] = null;
    runs.findByStatus.mockImplementation(async (wanted: string) => (wanted === 'queued' ? [run, { ...run }] : []));
    host.run.mockResolvedValue({ code: 0, stdout: `DECABILL_RUN_STARTED ${RUN}`, stderr: '' });
    await service.startQueued();

    expect(host.run).toHaveBeenCalledTimes(1);

    const [, script, options] = host.run.mock.calls[0];

    expect(script).not.toContain('secret-login');
    expect(script).not.toContain('set-password');
    expect(options?.input).toBeTruthy();
    // The password of the service's earlier set is used again: one recovery kit opens all.
    expect(sets.create).toHaveBeenCalledWith(expect.objectContaining({ password: 'set-password', retired: false }));

    sets.isItemBusy.mockResolvedValue(true);
    await service.startQueued();
    expect(host.run).toHaveBeenCalledTimes(1);
  });

  it('finishes a backup: sizes, first use of the set, retention', async () => {
    const { service, runs, sets, targets, events } = build({
      stdout: status('exited', 0, ['@initialized', files]),
    });
    const old = Array.from({ length: 60 }, (_, index) => ({
      id: `r${index}`,
      finishedAt: new Date(NOW.getTime() - index * 86_400_000),
    }));

    runs.findUsableBySets.mockResolvedValue(old);
    await service.followRunning(NOW);

    expect(runs.transition).toHaveBeenCalledWith(
      RUN,
      'running',
      expect.objectContaining({ status: 'succeeded', bytesTotal: '10', bytesAdded: '4' }),
    );
    expect(sets.update).toHaveBeenCalledWith('set', { initialized: true });
    expect(targets.update).toHaveBeenCalledWith('target', expect.objectContaining({ status: 'verified' }));
    expect(runs.markDeleting.mock.calls[0][0].length).toBeGreaterThan(0);
    expect(runs.markDeleting.mock.calls[0][0]).not.toContain('r0');
    expect(events.runFinished).toHaveBeenCalledTimes(1);
  });

  it('pins the host key only for the server that the run used', async () => {
    const key = `ssh-ed25519 ${'A'.repeat(68)}`;
    const keys = (...fields: string[]) => `@hostkeys ${[key, ...fields].map(b64).join(' ')}`;
    const named = build({ stdout: status('exited', 0, [keys('old.example.org', '2222'), files]) });

    await named.service.followRunning(NOW);
    expect(named.targets.pinHostKeys).toHaveBeenCalledWith('target', { host: 'old.example.org', port: 2222 }, [key]);
    expect(named.targets.update).not.toHaveBeenCalledWith(
      'target',
      expect.objectContaining({ config: expect.anything() }),
    );

    // A run started before the update does not name its server.
    const unnamed = build({ stdout: status('exited', 0, [keys(), files]) });

    await unnamed.service.followRunning(NOW);
    expect(unnamed.targets.pinHostKeys).not.toHaveBeenCalled();
  });

  it('reports a finished backup once when another process was faster', async () => {
    const { service, runs, events } = build({ stdout: status('exited', 0, [files]) });

    runs.transition.mockResolvedValue(false);
    await service.followRunning(NOW);

    expect(events.runFinished).not.toHaveBeenCalled();
    expect(runs.markDeleting).not.toHaveBeenCalled();
  });

  it('never counts a run without a snapshot as a backup', async () => {
    const { service, runs } = build({ stdout: status('exited', 0) });

    await service.followRunning(NOW);

    expect(runs.transition).toHaveBeenCalledWith(RUN, 'running', expect.objectContaining({ status: 'failed' }));
  });

  it('starts a new set after a missing or unreadable one', async () => {
    const { service, sets, runs } = build({ stdout: status('exited', 27) });

    await service.followRunning(NOW);

    expect(sets.update).toHaveBeenCalledWith('set', { retired: true });
    expect(runs.transition).toHaveBeenCalledWith(RUN, 'running', expect.objectContaining({ error: 'set_missing' }));
  });

  it('keeps following while the server cannot be reached, and stops after the limit', async () => {
    const { service, host, runs } = build();

    host.run.mockRejectedValue(new Error('no route'));
    await service.followRunning(new Date(NOW.getTime() + 3_600_000));
    expect(runs.transition).not.toHaveBeenCalled();

    await service.followRunning(new Date(NOW.getTime() + 25 * 3_600_000));
    expect(runs.transition).toHaveBeenCalledWith(RUN, 'running', expect.objectContaining({ error: 'timeout' }));
  });

  it('never restores to a server of another customer', async () => {
    const { service, restores, host } = build({ context: { ownerUserId: 'other' } });

    restores.findOpen.mockResolvedValue([
      { id: RUN, status: 'queued', userId: 'user', runId: RUN, subscriptionId: 'sub', subscriptionItemId: ITEM },
    ]);
    await service.startQueued();

    expect(host.run).not.toHaveBeenCalled();
    expect(restores.transition).toHaveBeenLastCalledWith(RUN, 'running', expect.objectContaining({ status: 'failed' }));
  });

  it.each([
    [{ status: 'succeeded' }, 'queued'],
    [{ status: 'failed', error: 'nothing_to_back_up' }, 'queued'],
    [{ status: 'failed', error: 'target_unreachable' }, 'failed'],
    [{ status: 'canceled' }, 'failed'],
  ])('after the safety backup %j the restore is %s', async (safety, expected) => {
    const { service, runs, restores } = build();

    restores.findOpen.mockResolvedValue([{ id: 'x', status: 'waiting', safetyRunId: 's' }]);
    runs.findById.mockResolvedValue(safety);
    await service.followRestores(NOW);

    expect(restores.transition).toHaveBeenCalledWith('x', 'waiting', expect.objectContaining({ status: expected }));
  });

  it('waits for the restart of a restored server and takes its final result', async () => {
    const { service, restores, host, events } = build();
    const restore = {
      id: RUN,
      status: 'running',
      subscriptionId: 'sub',
      subscriptionItemId: ITEM,
      startedAt: NOW,
      queuedAt: NOW,
    };

    restores.findOpen.mockResolvedValue([restore]);
    host.run.mockResolvedValue({ code: 0, stdout: status('exited', 0, ['@restart']), stderr: '' });
    await service.followRestores(NOW);
    expect(restores.transition).toHaveBeenCalledWith(RUN, 'running', expect.objectContaining({ status: 'finishing' }));
    expect(events.restoreFinished).not.toHaveBeenCalled();

    restore.status = 'finishing';
    host.run.mockResolvedValue({ code: 0, stdout: `${status('exited', 0)}\n@@finished 0`, stderr: '' });
    await service.followRestores(NOW);
    expect(events.restoreFinished).toHaveBeenCalledTimes(1);
  });

  it('names what stays stopped after a restore that was cut off', async () => {
    const { service, restores, host } = build();
    const open = { id: RUN, status: 'running', subscriptionItemId: ITEM, startedAt: NOW, queuedAt: NOW };

    restores.findOpen.mockResolvedValue([open]);
    host.run.mockResolvedValue({
      code: 0,
      stdout: status('lost', '-', [`@left ${b64('project_stopped:shop')}`]),
      stderr: '',
    });
    await service.followRestores(NOW);
    expect(restores.transition).toHaveBeenCalledWith(
      RUN,
      'running',
      expect.objectContaining({ status: 'failed', error: 'interrupted', warnings: ['project_stopped:shop'] }),
    );
  });

  it('purges a set only when none of its backups stay, and never while a restore reads it', async () => {
    const { service, sets, runs, host, set, restores } = build();
    const candidate = { ...set, initialized: true, retired: true };
    const deleting = [{ id: 'r1', snapshots: [{ id: SNAPSHOT, kind: 'files' }] }];

    sets.findCleanupCandidates.mockResolvedValue([candidate]);
    runs.findDeletingBySet.mockResolvedValue(deleting);
    runs.findUsableBySets.mockResolvedValue([{ id: 'r2', status: BACKUP_USABLE_STATUSES[0] }]);
    host.run.mockResolvedValue({ code: 0, stdout: 'DECABILL_RUN_STARTED', stderr: '' });
    await service.cleanup(NOW);
    expect(sets.claimCleanup).toHaveBeenCalledTimes(1);
    expect(sets.delete).not.toHaveBeenCalled();

    restores.findOpen.mockResolvedValue([{ status: 'running', runId: RUN }]);
    await service.cleanup(NOW);
    expect(sets.claimCleanup).toHaveBeenCalledTimes(1);
  });

  it('reports an overdue plan once', async () => {
    const { service, events, plan } = build();

    await service.checkOverdue(NOW);
    expect(events.overdue).toHaveBeenCalledTimes(1);

    plan.overdueNotifiedAt = NOW as never;
    await service.checkOverdue(NOW);
    expect(events.overdue).toHaveBeenCalledTimes(1);
  });
});
