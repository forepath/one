import { createBackupWorker, ITEM } from '../testing/backup-worker.testing';

import { BackupPlansService } from './backup-plans.service';

describe('BackupPlansService', () => {
  const actor = { userId: 'user', actorUserId: 'user' };

  function build(modules = { containerManager: true, applicationStore: true }) {
    const worker = createBackupWorker();
    const context = { ...worker.context(), modules };
    const access = {
      assertService: jest.fn(async () => context),
      listServicesOf: jest.fn(async () => [{ id: ITEM, subscriptionId: 'sub', hostname: 'srv' }]),
      ownerOf: () => 'user',
    };
    const plans = {
      listByItem: jest.fn(async (): Promise<unknown[]> => []),
      findById: jest.fn(async (): Promise<unknown> => worker.plan),
      create: jest.fn(async (data: object) => ({ id: 'plan', ...data })),
      save: jest.fn(async (data: object) => data),
      delete: jest.fn(),
    };
    const targets = {
      listByUser: jest.fn(async () => [{ ...worker.target, isDefault: true }]),
      findById: jest.fn(async (): Promise<unknown> => worker.target),
      findDefault: jest.fn(async (): Promise<unknown> => null),
    };
    const sets = { retireByPlan: jest.fn() };
    const events = { record: jest.fn(), targetMissing: jest.fn() };
    const runner = { startSoon: jest.fn() };
    const setup = { probe: jest.fn(async () => 'ready'), install: jest.fn(async () => true) };
    const containers = { hosts: { getInventory: jest.fn(async () => ({ projects: [], volumes: [] })) } };
    const service = new BackupPlansService(
      plans as never,
      targets as never,
      worker.runs as never,
      sets as never,
      access as never,
      setup as never,
      worker.storage,
      worker.queue,
      runner as never,
      worker.applications as never,
      events as never,
      containers as never,
    );

    return { ...worker, service, access, plans, targets, sets, events, runner, setup, containers };
  }

  const dto = {
    name: ' Nightly ',
    enabled: true,
    mode: 'full',
    fullInterval: 'weekly',
    schedule: { frequency: 'daily', time: '02:00', timezone: 'UTC' },
    contents: { entireServer: true, paths: [], excludes: [], projects: [], volumes: [], applications: [] },
    retention: { daily: 7, weekly: 4, monthly: 3 },
    stopContainers: false,
  } as never;

  it('shows the plans with their state and target', async () => {
    const { service, plans, plan } = build();

    plans.listByItem.mockResolvedValue([plan]);
    await expect(service.overview('sub', ITEM, actor)).resolves.toMatchObject({
      hasTarget: true,
      toolsStatus: 'ready',
      containerManager: true,
      plans: [{ name: 'Nightly', effectiveTargetName: 'Box', state: 'overdue' }],
    });
  });

  it('offers contents only of add-ons that the service has', async () => {
    const full = build();

    full.applications.findApplications.mockResolvedValue([
      { installationId: 'app-1', name: 'Wiki', project: 'decabill-wiki' },
    ]);
    await expect(full.service.contentOptions('sub', ITEM, actor)).resolves.toEqual({
      projects: [],
      volumes: [],
      applications: [{ id: 'app-1', name: 'Wiki', project: 'decabill-wiki' }],
    });

    const alone = build({ containerManager: false, applicationStore: false });

    await expect(alone.service.contentOptions('sub', ITEM, actor)).resolves.toEqual({
      projects: null,
      volumes: null,
      applications: null,
    });
    expect(alone.containers.hosts.getInventory).not.toHaveBeenCalled();
    expect(alone.applications.findApplications).not.toHaveBeenCalled();
  });

  it('creates a plan and refuses a target of another customer', async () => {
    const { service, plans, targets, events } = build();

    await service.create('sub', ITEM, dto, actor);
    expect(plans.create).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Nightly', fullInterval: 'never', nextRunAt: expect.any(Date) }),
    );
    expect(events.record).toHaveBeenCalledWith('user', actor, expect.objectContaining({ action: 'create' }));

    targets.findById.mockResolvedValue({ userId: 'other' });
    await expect(service.create('sub', ITEM, { ...(dto as object), targetId: 't' } as never, actor)).rejects.toThrow(
      'Backup target not found',
    );
  });

  it('keeps the next start when only the name of a plan changes', async () => {
    const { service, plan, plans } = build();
    const { nextRunAt } = plan;

    await service.update('sub', ITEM, 'plan', dto, actor);
    expect(plans.save).toHaveBeenCalledWith(expect.objectContaining({ nextRunAt }));

    await service.update('sub', ITEM, 'plan', { ...(dto as object), enabled: false } as never, actor);
    expect(plans.save).toHaveBeenLastCalledWith(expect.objectContaining({ nextRunAt: null }));
  });

  it('removes no plan with a running backup', async () => {
    const { service, runs, plans, sets } = build();

    runs.findOpenByPlan.mockResolvedValue({});
    await expect(service.remove('sub', ITEM, 'plan', actor)).rejects.toMatchObject({
      response: { code: 'backup_running' },
    });
    expect(plans.delete).not.toHaveBeenCalled();

    runs.findOpenByPlan.mockResolvedValue(null);
    await service.remove('sub', ITEM, 'plan', actor);
    expect(sets.retireByPlan).toHaveBeenCalledWith('plan');
    expect(plans.delete).toHaveBeenCalledWith('plan');
  });

  it('queues a backup by hand and starts it at once', async () => {
    const { service, runs, runner } = build();

    runs.create.mockImplementation(async (data: object) => ({ id: 'run-1', ...data }));
    await expect(service.runNow('sub', ITEM, 'plan', actor)).resolves.toEqual({ id: 'run-1' });
    expect(runs.create).toHaveBeenCalledWith(expect.objectContaining({ trigger: 'manual', actorUserId: 'user' }));
    expect(runner.startSoon).toHaveBeenCalledTimes(1);
  });

  it('finds no plan of another service', async () => {
    const { service, plan } = build();

    plan.subscriptionItemId = 'item-2';
    await expect(service.runNow('sub', ITEM, 'plan', actor)).rejects.toThrow('Backup plan not found');
  });

  it('starts with one nightly plan for the entire server, and asks for a target', async () => {
    const { service, plans, events, context } = build();

    await service.createDefaultPlan(context() as never);
    expect(plans.create).toHaveBeenCalledWith(
      expect.objectContaining({
        targetId: null,
        contents: expect.objectContaining({ entireServer: true }),
        schedule: expect.objectContaining({ timezone: 'Europe/Berlin' }),
      }),
    );
    expect(events.targetMissing).toHaveBeenCalledWith('user', {
      subscriptionId: 'sub',
      itemId: ITEM,
      serviceName: 'srv',
    });

    plans.listByItem.mockResolvedValue([{}]);
    await service.createDefaultPlan(context() as never);
    expect(plans.create).toHaveBeenCalledTimes(1);
  });

  it('installs the tools again, and lists services for filters', async () => {
    const { service, setup } = build();

    await service.retrySetup('sub', ITEM, actor);
    expect(setup.install).toHaveBeenCalledTimes(1);
    await expect(service.listServices(actor)).resolves.toEqual([
      { subscriptionId: 'sub', subscriptionItemId: ITEM, serviceName: 'srv' },
    ]);
  });
});
