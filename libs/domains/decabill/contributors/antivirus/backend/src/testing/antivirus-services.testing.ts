import { AntivirusAccessService } from '../services/antivirus-access.service';
import { AntivirusFilesService } from '../services/antivirus-files.service';
import { AntivirusResultsService } from '../services/antivirus-results.service';
import { AntivirusService } from '../services/antivirus.service';

export const SCAN_ID = '3f2b8c1a-5d4e-4f6a-9b7c-1a2b3c4d5e6f';
export const OTHER_SCAN = '4f2b8c1a-5d4e-4f6a-9b7c-1a2b3c4d5e6f';
export const ENTRY_ID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
export const b64 = (value: string): string => Buffer.from(value, 'utf-8').toString('base64');
export const now = (): number => Math.floor(Date.now() / 1000);

export function statusOutput(scans: string[] = []): string {
  return [
    '@@status',
    'installed=1',
    `engine=${b64('ClamAV 1.0.7/1/x')}`,
    'quarantine=0',
    '@@scans',
    ...scans,
    '@@end',
  ].join('\n');
}

/** The services of the add-on with a fake Decabill and a fake server around them. */
export class AntivirusTestServices {
  private readonly subscriptionsRepository = { findByIdOrThrow: jest.fn() };
  private readonly subscriptionItemsRepository = { findByIdAndSubscriptionId: jest.fn() };
  readonly subscriptionAddonsRepository = { findActiveBySubscriptionId: jest.fn() };
  private readonly servicePlansRepository = { findByIdOrThrow: jest.fn() };
  readonly addonModuleRegistry = { has: jest.fn() };
  readonly publisher = { publish: jest.fn() };
  readonly auditLog = { log: jest.fn().mockResolvedValue(undefined) };
  readonly scansRepository = {
    create: jest.fn(),
    findById: jest.fn(),
    findAnyById: jest.fn(),
    listByItem: jest.fn(),
    hasOpenFindings: jest.fn().mockResolvedValue(false),
    listRunningByItem: jest.fn(),
    claimNotification: jest.fn(),
    claimResult: jest.fn(),
    saveFindings: jest.fn(),
    updateFinding: jest.fn(),
    markFailed: jest.fn(),
    deleteAllOlderThan: jest.fn(),
  };
  readonly summariesRepository = { upsert: jest.fn(), recordScanResult: jest.fn(), findByItemId: jest.fn() };
  readonly host = {
    run: jest.fn(),
    assertReachable: jest.fn().mockResolvedValue(undefined),
    canReach: jest.fn().mockResolvedValue(true),
  };
  readonly setup = { runningTask: jest.fn(), startInstall: jest.fn() };
  readonly notify = Object.assign(jest.fn(), { resolve: jest.fn() });
  readonly sink = {
    forModule: jest.fn(() => this.notify),
    resolveServiceCondition: jest.fn().mockResolvedValue(1),
    signalStateChange: jest.fn(),
  };
  readonly item = {
    id: 'item-1',
    subscriptionId: 'sub-1',
    hostname: 'web-1.example.com',
    sshPrivateKey: 'KEY',
    providerReference: 'srv-1',
    provisioningStatus: 'active',
    serverInfoSnapshot: { publicIp: '1.2.3.4' },
    suspendedAt: null as Date | null,
  };
  private readonly access = new AntivirusAccessService(
    this.subscriptionsRepository as never,
    this.subscriptionItemsRepository as never,
    this.subscriptionAddonsRepository as never,
    this.addonModuleRegistry as never,
    this.publisher as never,
    this.auditLog as never,
  );
  private readonly settings = { scanRetentionDays: 90 } as never;
  private readonly results = new AntivirusResultsService(
    this.scansRepository as never,
    this.summariesRepository as never,
    this.host as never,
    this.setup as never,
    this.subscriptionAddonsRepository as never,
    this.servicePlansRepository as never,
    this.publisher as never,
    this.sink as never,
    this.settings,
  );
  readonly files = new AntivirusFilesService(
    this.access,
    this.results,
    this.scansRepository as never,
    this.host as never,
  );
  readonly service = new AntivirusService(
    this.access,
    this.results,
    this.scansRepository as never,
    this.host as never,
    this.setup as never,
    this.subscriptionsRepository as never,
    this.subscriptionAddonsRepository as never,
    this.servicePlansRepository as never,
    this.publisher as never,
    this.settings,
  );
  readonly reset = (): void => {
    jest.clearAllMocks();
    this.addonModuleRegistry.has.mockReturnValue(true);
    this.item.suspendedAt = null;
    this.subscriptionsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: 'active',
      number: 'SUB-1',
    });
    this.servicePlansRepository.findByIdOrThrow.mockResolvedValue({ id: 'plan-1', name: 'Plan' });
    this.subscriptionAddonsRepository.findActiveBySubscriptionId.mockResolvedValue([
      {
        status: 'active',
        // Order-time snapshot: never read for admin this.settings (the live catalog default below is).
        configSnapshot: { ANTIVIRUS_SCANNER_MODE: 'daemon' },
        addon: {
          id: 'addon-1',
          key: 'antivirus',
          moduleKey: 'antivirus',
          implementationType: 'module',
          name: 'Antivirus',
          configDefaultValues: { ANTIVIRUS_SCANNER_MODE: 'on-demand' },
        },
      },
    ]);
    this.subscriptionItemsRepository.findByIdAndSubscriptionId.mockResolvedValue(this.item);
    this.scansRepository.create.mockImplementation(async (input) => ({ ...input }));
    this.scansRepository.listRunningByItem.mockResolvedValue([]);
    this.scansRepository.listByItem.mockResolvedValue([]);
    this.scansRepository.hasOpenFindings.mockResolvedValue(false);
    this.scansRepository.claimNotification.mockResolvedValue(true);
    this.scansRepository.claimResult.mockResolvedValue(true);
    this.scansRepository.saveFindings.mockResolvedValue(undefined);
    this.scansRepository.updateFinding.mockResolvedValue(true);
    this.scansRepository.markFailed.mockResolvedValue(undefined);
    this.setup.runningTask.mockReturnValue(null);
  };
}
