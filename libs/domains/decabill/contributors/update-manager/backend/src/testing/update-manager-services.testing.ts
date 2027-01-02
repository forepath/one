import type { UpdateManagerRunEntity } from '../entities/update-manager-run.entity';
import { UpdateManagerAccessService } from '../services/update-manager-access.service';
import { UpdateManagerFailuresService } from '../services/update-manager-failures.service';
import { UpdateManagerHostService } from '../services/update-manager-host.service';
import { UpdateManagerRunSpecsService } from '../services/update-manager-run-specs.service';
import { UpdateManagerRunsService } from '../services/update-manager-runs.service';
import { UpdateManagerSetupService } from '../services/update-manager-setup.service';
import { UpdateManagerStatusService } from '../services/update-manager-status.service';
import { UpdateManagerService } from '../services/update-manager.service';

export const SUB = '11111111-1111-4111-8111-111111111111';
export const ITEM = '22222222-2222-4222-8222-222222222222';
export const RUN = '33333333-3333-4333-8333-333333333333';
export const OWNER = 'owner-1';
export const PROBE_OUTPUT = [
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

export function makeRun(overrides: Partial<UpdateManagerRunEntity> = {}): UpdateManagerRunEntity {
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

interface TestOptions {
  moduleKeys?: string[];
  item?: Record<string, unknown>;
  running?: UpdateManagerRunEntity | null;
}

/** The services of the add-on with a fake Decabill and a fake server around them. */
export class UpdateManagerTestServices {
  readonly item = {
    id: ITEM,
    subscriptionId: SUB,
    provisioningStatus: 'active',
    providerReference: 'srv-1',
    sshPrivateKey: 'key',
    serverInfoSnapshot: { publicIp: '203.0.113.10' },
    suspendedAt: null,
  };
  readonly subscriptionAddonsRepository = {
    findActiveBySubscriptionId: jest.fn(),
  };
  readonly nodeExecution = {
    usesAgent: jest.fn().mockResolvedValue(false),
    canExecute: jest.fn().mockResolvedValue(true),
    exec: jest.fn().mockResolvedValue({ code: 0, stdout: 'DECABILL_RUN_STARTED\n', stderr: '', transport: 'ssh' }),
  };
  readonly publisher = { publish: jest.fn() };
  readonly auditLog = { log: jest.fn().mockResolvedValue(undefined) };
  readonly runsRepository = {
    create: jest.fn().mockImplementation(async (input) => makeRun({ ...input, status: 'running' })),
    findRunningForItem: jest.fn(),
    findForItem: jest.fn(),
    listForItem: jest.fn().mockResolvedValue([makeRun()]),
    finishIfRunning: jest.fn().mockResolvedValue(true),
  };
  readonly summariesRepository = { upsert: jest.fn().mockResolvedValue(undefined), findByItemId: jest.fn() };
  readonly addonsRepository = {
    findById: jest
      .fn()
      .mockResolvedValue({ id: 'addon-live', configDefaultValues: { UPDATES_DEFAULT_AUTOMATIC: 'all' } }),
  };
  readonly notify = Object.assign(jest.fn(), { resolve: jest.fn() });
  readonly sink = { forModule: jest.fn().mockReturnValue(this.notify), signalStateChange: jest.fn() };
  private readonly subscriptionsRepository = {
    findByIdOrThrow: jest.fn().mockResolvedValue({ id: SUB, userId: OWNER, status: 'active', planId: 'plan' }),
  };
  private readonly subscriptionItemsRepository = {
    findByIdAndSubscriptionId: jest.fn().mockResolvedValue(this.item),
  };
  private readonly plansRepository = { findByIdOrThrow: jest.fn().mockResolvedValue({ id: 'plan', name: 'Plan' }) };
  private readonly addonModuleRegistry = { has: jest.fn().mockReturnValue(true) };
  private readonly access = new UpdateManagerAccessService(
    this.subscriptionsRepository as never,
    this.subscriptionItemsRepository as never,
    this.subscriptionAddonsRepository as never,
    this.addonModuleRegistry as never,
    this.publisher as never,
    this.auditLog as never,
  );
  readonly failures = new UpdateManagerFailuresService(
    this.subscriptionsRepository as never,
    this.subscriptionAddonsRepository as never,
    this.plansRepository as never,
    this.publisher as never,
  );
  private readonly host = new UpdateManagerHostService(this.nodeExecution as never);
  readonly status = new UpdateManagerStatusService(this.host, this.summariesRepository as never, this.sink as never);
  private readonly specs = new UpdateManagerRunSpecsService(this.subscriptionAddonsRepository as never);
  readonly runs = new UpdateManagerRunsService(
    this.runsRepository as never,
    this.host,
    this.status,
    this.subscriptionsRepository as never,
    this.publisher as never,
  );
  readonly setup = new UpdateManagerSetupService(
    this.runs,
    this.specs,
    this.host,
    this.failures,
    this.runsRepository as never,
    this.subscriptionItemsRepository as never,
    this.addonsRepository as never,
  );
  readonly service = new UpdateManagerService(
    this.access,
    this.host,
    this.status,
    this.specs,
    this.runs,
    this.runsRepository as never,
  );

  constructor({ item = {}, moduleKeys = ['update-manager'], running = null }: TestOptions = {}) {
    Object.assign(this.item, item);
    this.runsRepository.findRunningForItem.mockResolvedValue(running);
    this.subscriptionAddonsRepository.findActiveBySubscriptionId.mockResolvedValue(
      moduleKeys.map((moduleKey) => ({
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
    );
  }
}
