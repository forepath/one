import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';

import { ProvisioningStatus } from '../../../entities/subscription-item.entity';
import { SubscriptionStatus } from '../../../entities/subscription.entity';
import type { UpdateManagerRunEntity } from '../entities/update-manager-run.entity';
import { UpdateManagerTaskRunningError } from '../repositories/update-manager-runs.repository';

import {
  isProtected,
  parseConfigBoolean,
  readDefaultAutomaticMode,
  toAutomaticMode,
  toRunDto,
  UpdateManagerService,
} from './update-manager.service';

const SUB = '11111111-1111-4111-8111-111111111111';
const ITEM = '22222222-2222-4222-8222-222222222222';
const RUN = '33333333-3333-4333-8333-333333333333';
const OWNER = 'owner-1';
const PROBE_STDOUT = [
  '@@os',
  'ubuntu\t24.04\tUbuntu',
  '@@tooling',
  'installed',
  '@@managers',
  'apt',
  '@@apt-upgradable',
  'openssl/noble-security 3.0.2 amd64 [upgradable from: 3.0.1]',
  '@@reboot',
  'no',
  '@@auto',
  'security',
  '@@end',
].join('\n');

function makeRun(overrides: Partial<UpdateManagerRunEntity> = {}): UpdateManagerRunEntity {
  return {
    id: RUN,
    tenantId: 'default',
    subscriptionId: SUB,
    subscriptionItemId: ITEM,
    action: 'upgrade',
    manager: 'apt',
    packages: [],
    option: 'all',
    status: 'running',
    exitCode: null,
    logTail: null,
    actorUserId: OWNER,
    asAdmin: false,
    startedAt: new Date(),
    finishedAt: null,
    createdAt: new Date(),
    ...overrides,
  };
}

function setup(
  options: {
    moduleKeys?: string[];
    item?: Record<string, unknown>;
    running?: UpdateManagerRunEntity | null;
    sink?: unknown;
  } = {},
) {
  const item = {
    id: ITEM,
    subscriptionId: SUB,
    provisioningStatus: ProvisioningStatus.ACTIVE,
    providerReference: 'srv-1',
    sshPrivateKey: 'key',
    serverInfoSnapshot: { publicIp: '203.0.113.10' },
    suspendedAt: null,
    ...options.item,
  };
  const subscriptionsRepository = {
    findByIdOrThrow: jest
      .fn()
      .mockResolvedValue({ id: SUB, userId: OWNER, status: SubscriptionStatus.ACTIVE, planId: 'plan' }),
  };
  const subscriptionItemsRepository = { findByIdAndSubscriptionId: jest.fn().mockResolvedValue(item) };
  const subscriptionAddonsRepository = {
    findActiveBySubscriptionId: jest.fn().mockResolvedValue(
      (options.moduleKeys ?? ['update-manager']).map((moduleKey) => ({
        status: 'active',
        // Order-time snapshot: only the automatic updates are the customer's choice, never admin-only flags.
        configSnapshot: { UPDATES_DEFAULT_AUTOMATIC: 'all', UPDATES_UNINSTALL_ON_DEACTIVATION: 'true' },
        addon: {
          id: `addon-${moduleKey}`,
          key: moduleKey,
          name: moduleKey,
          implementationType: 'module',
          moduleKey,
          configDefaultValues: { UPDATES_DEFAULT_AUTOMATIC: 'off' },
        },
      })),
    ),
  };
  const servicePlansRepository = { findByIdOrThrow: jest.fn().mockResolvedValue({ id: 'plan', name: 'Plan' }) };
  const nodeExecution = {
    usesAgent: jest.fn().mockResolvedValue(false),
    canExecute: jest.fn().mockResolvedValue(true),
    exec: jest.fn().mockResolvedValue({ code: 0, stdout: 'DECABILL_RUN_STARTED\n', stderr: '', transport: 'ssh' }),
  };
  const addonModuleRegistry = { has: jest.fn().mockReturnValue(true) };
  const billingNotificationPublisher = { publish: jest.fn() };
  const auditLog = { log: jest.fn().mockResolvedValue(undefined) };
  const runsRepository = {
    create: jest.fn().mockImplementation(async (input) => makeRun({ ...input, status: 'running' })),
    findRunningForItem: jest.fn().mockResolvedValue(options.running ?? null),
    findForItem: jest.fn(),
    listForItem: jest.fn().mockResolvedValue([makeRun()]),
    finishIfRunning: jest.fn().mockResolvedValue(true),
  };
  const summariesRepository = { upsert: jest.fn().mockResolvedValue(undefined), findByItemId: jest.fn() };
  const addonsRepository = {
    findById: jest
      .fn()
      .mockResolvedValue({ id: 'addon-live', configDefaultValues: { UPDATES_DEFAULT_AUTOMATIC: 'all' } }),
  };
  const service = new UpdateManagerService(
    subscriptionsRepository as never,
    subscriptionItemsRepository as never,
    subscriptionAddonsRepository as never,
    servicePlansRepository as never,
    nodeExecution as never,
    addonModuleRegistry as never,
    billingNotificationPublisher as never,
    auditLog as never,
    runsRepository as never,
    summariesRepository as never,
    addonsRepository as never,
    options.sink as never,
  );

  return {
    service,
    nodeExecution,
    runsRepository,
    summariesRepository,
    billingNotificationPublisher,
    auditLog,
    addonsRepository,
    subscriptionAddonsRepository,
    item,
  };
}

describe('UpdateManagerService', () => {
  describe('access', () => {
    it('hides services of other customers', async () => {
      const { service } = setup();

      await expect(service.getOverview(SUB, ITEM, { userId: 'someone-else' })).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('requires the active add-on', async () => {
      const { service } = setup({ moduleKeys: ['container-manager'] });

      await expect(service.listRuns(SUB, ITEM, { userId: OWNER })).rejects.toThrow('Update Manager is not enabled');
    });

    it('blocks customers on suspended services but not admins', async () => {
      const { service } = setup({ item: { suspendedAt: new Date() } });

      await expect(service.listRuns(SUB, ITEM, { userId: OWNER })).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.listRuns(SUB, ITEM, { asAdmin: true })).resolves.toEqual({ runs: [expect.any(Object)] });
    });

    it('needs SSH access or a connected agent', async () => {
      const { service } = setup({ item: { sshPrivateKey: null } });

      await expect(service.getOverview(SUB, ITEM, { userId: OWNER })).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  it('builds the overview from the host probe and stores the summary', async () => {
    const { service, nodeExecution, summariesRepository } = setup();

    nodeExecution.exec.mockResolvedValueOnce({ code: 0, stdout: PROBE_STDOUT, stderr: '', transport: 'ssh' });

    const overview = await service.getOverview(SUB, ITEM, { userId: OWNER });

    expect(overview.systemManager).toBe('apt');
    expect(overview.managers[0]).toEqual(
      expect.objectContaining({ manager: 'apt', pendingCount: 1, securityCount: 1, capabilities: expect.any(Object) }),
    );
    expect(overview.automaticUpdates).toBe('security');
    expect(nodeExecution.exec).toHaveBeenCalledWith(
      expect.anything(),
      expect.stringContaining('@@end'),
      expect.objectContaining({ purpose: 'update-manager', sshHost: '203.0.113.10' }),
    );
    expect(summariesRepository.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ pendingCount: 1, securityCount: 1 }),
    );
  });

  it('resolves state notices when the summary is back to normal and refreshes the to-dos on changes', async () => {
    const notify = Object.assign(jest.fn(), { resolve: jest.fn() });
    const sink = { forModule: jest.fn().mockReturnValue(notify), signalStateChange: jest.fn() };
    const { service, nodeExecution, summariesRepository } = setup({ sink });
    const cleanProbe = PROBE_STDOUT.replace('openssl/noble-security 3.0.2 amd64 [upgradable from: 3.0.1]\n', '');

    summariesRepository.findByItemId.mockResolvedValue({ securityCount: 2, rebootRequired: true });
    nodeExecution.exec.mockResolvedValueOnce({ code: 0, stdout: cleanProbe, stderr: '', transport: 'ssh' });
    await service.getOverview(SUB, ITEM, { userId: OWNER });

    expect(sink.forModule).toHaveBeenCalledWith('update-manager', { subscriptionId: SUB, itemId: ITEM });
    expect(notify).not.toHaveBeenCalled();
    expect(notify.resolve.mock.calls.map(([resolution]) => resolution.code)).toEqual([
      'update_manager.security_updates_pending',
      'update_manager.reboot_required',
    ]);
    expect(sink.signalStateChange).toHaveBeenCalledTimes(1);

    // Unchanged state: no resolution and no action center refresh.
    sink.signalStateChange.mockClear();
    notify.resolve.mockClear();
    summariesRepository.findByItemId.mockResolvedValue({ securityCount: 0, rebootRequired: false });
    nodeExecution.exec.mockResolvedValueOnce({ code: 0, stdout: cleanProbe, stderr: '', transport: 'ssh' });
    await service.getOverview(SUB, ITEM, { userId: OWNER });

    expect(notify.resolve).not.toHaveBeenCalled();
    expect(sink.signalStateChange).not.toHaveBeenCalled();
  });

  it('starts a detached run, audits it and publishes the action', async () => {
    const { service, nodeExecution, runsRepository, auditLog, billingNotificationPublisher } = setup();
    const run = await service.upgrade(SUB, ITEM, { manager: 'apt', scope: 'security' }, { userId: OWNER });

    expect(run).toEqual(expect.objectContaining({ action: 'upgrade', status: 'running', initiator: 'customer' }));
    expect(runsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'upgrade', option: 'security' }),
    );
    expect(nodeExecution.exec.mock.calls[0][1]).toContain(`--unit=decabill-update-manager-${RUN}`);
    expect(auditLog.log).toHaveBeenCalledWith(expect.objectContaining({ process: 'update_manager.packages.upgrade' }));
    expect(billingNotificationPublisher.publish).toHaveBeenCalledWith(
      'addon.action_performed',
      expect.objectContaining({ moduleKey: 'update-manager', resourceId: RUN }),
      OWNER,
    );
  });

  it('audits tooling and automatic-update changes with short action names', async () => {
    const { service, auditLog } = setup();

    await service.setAutomaticUpdates(SUB, ITEM, 'off', { userId: OWNER });
    await service.installTooling(SUB, ITEM, { asAdmin: true, actorUserId: 'admin-1' });

    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({ process: 'update_manager.automatic_updates.set' }),
    );
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({
        process: 'update_manager.tooling.install',
        context: expect.objectContaining({ actorUserId: 'admin-1', asAdmin: true }),
      }),
    );
  });

  it('refuses a second task while one runs', async () => {
    const { service, runsRepository } = setup({ running: makeRun() });

    await expect(service.refresh(SUB, ITEM, undefined, { userId: OWNER })).rejects.toBeInstanceOf(ConflictException);
    expect(runsRepository.create).not.toHaveBeenCalled();
  });

  it('fails the row when the run cannot be started', async () => {
    const { service, nodeExecution, runsRepository } = setup();

    nodeExecution.exec.mockResolvedValueOnce({ code: 1, stdout: '', stderr: 'boom\nmore', transport: 'ssh' });

    await expect(service.installTooling(SUB, ITEM, { userId: OWNER })).rejects.toBeInstanceOf(ConflictException);
    expect(runsRepository.finishIfRunning).toHaveBeenCalledWith(
      RUN,
      expect.objectContaining({ status: 'failed', logTail: 'boom' }),
    );
  });

  it('validates package names and capabilities', async () => {
    const { service } = setup();

    await expect(
      service.installPackages(SUB, ITEM, { manager: 'apt', packages: ['curl;id'] }, { userId: OWNER }),
    ).rejects.toThrow('Invalid package name');
    await expect(
      service.installPackages(SUB, ITEM, { manager: 'flatpak', packages: ['org.a.B'] }, { userId: OWNER }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.upgrade(SUB, ITEM, { manager: 'snap', scope: 'security' }, { userId: OWNER }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.upgrade(SUB, ITEM, { manager: 'apt', scope: 'packages' }, { userId: OWNER })).rejects.toThrow(
      'Select at least one package',
    );
  });

  it('protects base packages and the packages of other active add-ons from removal', async () => {
    const { service } = setup({ moduleKeys: ['update-manager', 'container-manager', 'antivirus'] });

    await expect(
      service.removePackages(SUB, ITEM, { manager: 'apt', packages: ['openssh-server'] }, { userId: OWNER }),
    ).rejects.toThrow('Protected packages cannot be removed: openssh-server');
    await expect(
      service.removePackages(
        SUB,
        ITEM,
        { manager: 'apt', packages: ['docker-ce', 'clamav-daemon'] },
        { userId: OWNER },
      ),
    ).rejects.toThrow('docker-ce, clamav-daemon');
    await expect(
      service.removePackages(SUB, ITEM, { manager: 'dnf', packages: ['kernel-core'] }, { userId: OWNER }),
    ).rejects.toThrow('kernel-core');
  });

  it('allows Docker removal when the Container Manager is not active', async () => {
    const { service, nodeExecution } = setup();

    await service.removePackages(SUB, ITEM, { manager: 'apt', packages: ['docker-ce'] }, { userId: OWNER });

    expect(nodeExecution.exec).toHaveBeenCalled();
  });

  it('finishes a run once from its host status and publishes the result', async () => {
    const { service, nodeExecution, runsRepository, billingNotificationPublisher, item } = setup();
    const tail = Buffer.from('done\n').toString('base64');

    nodeExecution.exec
      .mockResolvedValueOnce({ code: 0, stdout: `@@run ${RUN} exited 0\n${tail}\n`, stderr: '', transport: 'ssh' })
      .mockResolvedValueOnce({ code: 0, stdout: PROBE_STDOUT, stderr: '', transport: 'ssh' });

    await service.syncRunsForItem(item as never, [makeRun()]);

    expect(runsRepository.finishIfRunning).toHaveBeenCalledWith(RUN, {
      status: 'completed',
      exitCode: 0,
      logTail: 'done\n',
    });
    expect(billingNotificationPublisher.publish).toHaveBeenCalledWith(
      'system_update.completed',
      expect.objectContaining({ runId: RUN, action: 'upgrade', manager: 'apt', exitCode: 0 }),
      OWNER,
    );

    runsRepository.finishIfRunning.mockResolvedValue(false);
    billingNotificationPublisher.publish.mockClear();
    nodeExecution.exec.mockResolvedValueOnce({
      code: 0,
      stdout: `@@run ${RUN} lost -\n\n`,
      stderr: '',
      transport: 'ssh',
    });

    await service.syncRunsForItem(item as never, [makeRun()]);

    expect(billingNotificationPublisher.publish).not.toHaveBeenCalled();
  });

  it('keeps running runs and returns the live log tail', async () => {
    const { service, nodeExecution, runsRepository } = setup();

    runsRepository.findForItem.mockResolvedValue(makeRun());
    nodeExecution.exec.mockResolvedValueOnce({
      code: 0,
      stdout: `@@run ${RUN} running -\n${Buffer.from('step 1').toString('base64')}\n`,
      stderr: '',
      transport: 'ssh',
    });

    const detail = await service.getRun(SUB, ITEM, RUN, { userId: OWNER });

    expect(detail).toEqual(expect.objectContaining({ status: 'running', logTail: 'step 1' }));
    expect(runsRepository.finishIfRunning).not.toHaveBeenCalled();
  });

  it('schedules a reboot and records it', async () => {
    const { service, nodeExecution, runsRepository } = setup();

    nodeExecution.exec.mockResolvedValueOnce({ code: 0, stdout: 'REBOOT_SCHEDULED\n', stderr: '', transport: 'ssh' });

    await expect(service.reboot(SUB, ITEM, { userId: OWNER })).resolves.toEqual({ scheduledAt: expect.any(String) });
    expect(runsRepository.finishIfRunning).toHaveBeenCalledWith(RUN, expect.objectContaining({ status: 'completed' }));
  });

  it('installs the tooling in the background on activation with the live catalog default', async () => {
    const { service, nodeExecution, runsRepository, addonsRepository } = setup();

    expect(service.startToolingInstallInBackground({ subscriptionId: SUB, itemId: ITEM, addonId: 'addon-live' })).toBe(
      true,
    );
    expect(service.startToolingInstallInBackground({ subscriptionId: SUB, itemId: ITEM })).toBe(false);

    for (let tick = 0; tick < 5; tick++) await new Promise((resolve) => setImmediate(resolve));

    expect(addonsRepository.findById).toHaveBeenCalledWith('addon-live');
    expect(runsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'install-tooling', option: 'all', actorUserId: null }),
    );
    expect(nodeExecution.exec).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(String),
      expect.objectContaining({ purpose: 'update-manager-setup', waitForSshMs: 600_000 }),
    );
  });

  it('refuses the reboot while a Network Manager change is pending', async () => {
    const { service, nodeExecution, runsRepository } = setup();

    nodeExecution.exec.mockResolvedValueOnce({
      code: 4,
      stdout: 'NETWORK_CHANGE_PENDING\n',
      stderr: '',
      transport: 'ssh',
    });

    await expect(service.reboot(SUB, ITEM, { userId: OWNER })).rejects.toThrow('Network Manager change');
    expect(runsRepository.finishIfRunning).toHaveBeenCalledWith(RUN, expect.objectContaining({ status: 'failed' }));
    expect(nodeExecution.exec.mock.calls[0][1]).toContain('/etc/decabill/network/pending/*.pending');
  });

  it('maps a lost race for the running slot to the same conflict', async () => {
    const { service, runsRepository, nodeExecution } = setup();

    runsRepository.create.mockRejectedValueOnce(new UpdateManagerTaskRunningError());

    await expect(service.refresh(SUB, ITEM, undefined, { userId: OWNER })).rejects.toThrow(
      'Another Update Manager task is running on this service',
    );
    expect(nodeExecution.exec).not.toHaveBeenCalled();
  });

  it('uses the automatic updates of the order and admin-only flags of the live catalog add-on', async () => {
    const { service, runsRepository, addonsRepository, subscriptionAddonsRepository } = setup();

    // Row snapshot says "all", the live catalog add-on of the row says "off".
    await service.installTooling(SUB, ITEM, { userId: OWNER });
    expect(runsRepository.create).toHaveBeenLastCalledWith(expect.objectContaining({ option: 'all' }));

    const [row] = await subscriptionAddonsRepository.findActiveBySubscriptionId();

    subscriptionAddonsRepository.findActiveBySubscriptionId.mockResolvedValue([
      { ...row, configSnapshot: { UPDATES_DEFAULT_AUTOMATIC: 'rm -rf' } },
    ]);
    await service.installTooling(SUB, ITEM, { userId: OWNER });
    expect(runsRepository.create).toHaveBeenLastCalledWith(expect.objectContaining({ option: 'off' }));

    addonsRepository.findById.mockResolvedValueOnce({
      configDefaultValues: { UPDATES_UNINSTALL_ON_DEACTIVATION: 'YES' },
    });
    await expect(service.uninstallOnDeactivationEnabled('addon-live')).resolves.toBe(true);
    addonsRepository.findById.mockResolvedValueOnce({ configDefaultValues: {} });
    await expect(service.uninstallOnDeactivationEnabled('addon-live')).resolves.toBe(false);
    await expect(service.uninstallOnDeactivationEnabled(undefined)).resolves.toBe(false);
  });

  it('passes the protected packages to install and upgrade tasks (host dry run)', async () => {
    const { service, nodeExecution } = setup({ moduleKeys: ['update-manager', 'container-manager'] });

    await service.installPackages(SUB, ITEM, { manager: 'apt', packages: ['sysvinit-core'] }, { userId: OWNER });

    const command = nodeExecution.exec.mock.calls[0][1] as string;
    const script = Buffer.from(/printf '%s' '([A-Za-z0-9+/=]+)'/.exec(command)?.[1] ?? '', 'base64').toString('utf-8');

    expect(script).toContain("apt-get -s install 'sysvinit-core'");
    expect(script).toMatch(/grep -Ex '\^\(.*openssh-server.*docker-ce/);
  });

  it('refuses package names with a trailing - (apt would remove them)', async () => {
    const { service } = setup();

    await expect(
      service.installPackages(SUB, ITEM, { manager: 'apt', packages: ['openssh-server-'] }, { userId: OWNER }),
    ).rejects.toThrow('Invalid package name');
    await expect(
      service.upgrade(SUB, ITEM, { manager: 'apt', scope: 'packages', packages: ['systemd-'] }, { userId: OWNER }),
    ).rejects.toThrow('Invalid package name');
  });

  describe('tooling removal on deactivation', () => {
    async function flush(rounds = 20): Promise<void> {
      for (let round = 0; round < rounds; round++) await new Promise((resolve) => setImmediate(resolve));
    }

    function fastWaits(service: UpdateManagerService, maxMs = 60_000): void {
      Object.assign(service as unknown as Record<string, number>, {
        uninstallWaitPollMs: 1,
        uninstallWaitMaxMs: maxMs,
      });
    }

    it('waits for a running task (e.g. the tooling install) and then removes the tooling', async () => {
      const { service, runsRepository, nodeExecution } = setup();
      const install = makeRun({ action: 'install-tooling', actorUserId: null });

      fastWaits(service);
      // Running on the first two looks (and the host still reports it running), then finished.
      runsRepository.findRunningForItem
        .mockResolvedValueOnce(install)
        .mockResolvedValueOnce(install)
        .mockResolvedValueOnce(install)
        .mockResolvedValue(null);
      nodeExecution.exec.mockImplementation(async (_item: unknown, command: string) =>
        command.includes('@@run')
          ? { code: 0, stdout: `@@run ${RUN} running -\n\n`, stderr: '', transport: 'ssh' }
          : { code: 0, stdout: 'DECABILL_RUN_STARTED\n', stderr: '', transport: 'ssh' },
      );

      service.startToolingUninstallInBackground({ subscriptionId: SUB, itemId: ITEM });
      await new Promise((resolve) => setTimeout(resolve, 30));
      await flush();

      expect(runsRepository.create).toHaveBeenCalledTimes(1);
      expect(runsRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'uninstall-tooling', actorUserId: null }),
      );
    });

    it('does not start a second removal while one already runs', async () => {
      const { service, runsRepository } = setup();

      fastWaits(service);
      runsRepository.findRunningForItem.mockResolvedValue(makeRun({ action: 'uninstall-tooling' }));

      service.startToolingUninstallInBackground({ subscriptionId: SUB, itemId: ITEM });
      await flush();

      expect(runsRepository.create).not.toHaveBeenCalled();
    });

    it('gives up after the maximum wait without starting the removal', async () => {
      const { service, runsRepository } = setup();
      const warn = jest
        .spyOn((service as unknown as { logger: { warn: () => void } }).logger, 'warn')
        .mockImplementation();

      fastWaits(service, 0);
      runsRepository.findRunningForItem.mockResolvedValue(makeRun({ action: 'upgrade' }));

      service.startToolingUninstallInBackground({ subscriptionId: SUB, itemId: ITEM });
      await flush();

      expect(runsRepository.create).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('gave up'));
    });
  });

  it('maps runs and helpers', () => {
    expect(parseConfigBoolean('True')).toBe(true);
    expect(parseConfigBoolean('1')).toBe(true);
    expect(parseConfigBoolean('no')).toBe(false);
    expect(parseConfigBoolean(undefined)).toBe(false);
    expect(toRunDto(makeRun({ asAdmin: true })).initiator).toBe('admin');
    expect(toRunDto(makeRun({ actorUserId: null })).initiator).toBe('system');
    expect(readDefaultAutomaticMode({ UPDATES_DEFAULT_AUTOMATIC: ' ALL ' })).toBe('all');
    expect(readDefaultAutomaticMode({ UPDATES_DEFAULT_AUTOMATIC: 'weekly' })).toBe('security');
    expect(toAutomaticMode('all')).toBe('all');
    expect(toAutomaticMode('off')).toBe('off');
    expect(toAutomaticMode("all'; reboot")).toBeUndefined();
    expect(toAutomaticMode(undefined)).toBeUndefined();
    expect(isProtected('linux-image-6.8', { names: [], prefixes: ['linux-image-'] })).toBe(true);
  });
});
