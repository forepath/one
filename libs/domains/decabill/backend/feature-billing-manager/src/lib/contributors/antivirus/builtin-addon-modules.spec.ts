import { createBuiltinAddonModules, isTruthy } from './builtin-addon-modules';

describe('Antivirus addon module', () => {
  const setupService = {
    startInstall: jest.fn(),
    uninstall: jest.fn().mockResolvedValue(undefined),
    startUninstallWhenIdle: jest.fn().mockReturnValue('started'),
    disableSchedule: jest.fn().mockResolvedValue(undefined),
  };
  const base = {
    subscriptionId: 'sub-1',
    subscriptionItemId: 'item-1',
    addonId: 'a',
    addonKey: 'antivirus',
    provider: 'hetzner',
  };

  beforeEach(() => jest.clearAllMocks());

  it('declares the integrated catalog add-on, tab, settings and config fields', () => {
    const [module] = createBuiltinAddonModules({ setupService: setupService as never });

    expect(module.key).toBe('antivirus');
    expect(module.integratedCatalogAddon).toEqual(
      expect.objectContaining({
        key: 'antivirus',
        compatibleOsImages: expect.arrayContaining(['ubuntu>=22.04', 'rocky>=9']),
      }),
    );
    expect(module.serviceTabs).toEqual([{ id: 'antivirus', label: 'Antivirus', order: 120 }]);
    expect(module.configFields?.map((field) => field.key)).toEqual([
      'ANTIVIRUS_SCANNER_MODE',
      'ANTIVIRUS_UNINSTALL_ON_DEACTIVATION',
    ]);
    expect(module.settings?.map((setting) => setting.key)).toEqual([
      'BILLING_ANTIVIRUS_COLLECT_INTERVAL',
      'BILLING_ANTIVIRUS_COLLECT_CONCURRENCY',
      'BILLING_ANTIVIRUS_SCAN_RETENTION_DAYS',
      'BILLING_ANTIVIRUS_DATABASE_MIRROR',
    ]);
  });

  it('installs in the background with the scanner mode of the live catalog add-on, not the order snapshot', async () => {
    const readCatalogDefaults = jest.fn().mockResolvedValue({ ANTIVIRUS_SCANNER_MODE: 'on-demand' });
    const [module] = createBuiltinAddonModules({ setupService: setupService as never, readCatalogDefaults });

    await module.provision({ ...base, configSnapshot: { ANTIVIRUS_SCANNER_MODE: 'daemon' } });

    expect(readCatalogDefaults).toHaveBeenCalledWith('a');
    expect(setupService.startInstall).toHaveBeenCalledWith(
      expect.objectContaining(base),
      'on-demand',
      expect.any(Function),
    );
  });

  it('keeps ClamAV on deactivation and only stops the schedule, whatever the order snapshot says', async () => {
    const readCatalogDefaults = jest.fn().mockResolvedValue({});
    const [module] = createBuiltinAddonModules({ setupService: setupService as never, readCatalogDefaults });

    await module.teardown({
      ...base,
      teardownReason: 'deactivation',
      configSnapshot: { ANTIVIRUS_UNINSTALL_ON_DEACTIVATION: 'true' },
    });

    expect(setupService.disableSchedule).toHaveBeenCalled();
    expect(setupService.startUninstallWhenIdle).not.toHaveBeenCalled();
  });

  it('removes ClamAV in the background on deactivation when the catalog says so, never on subscription teardown', async () => {
    const readCatalogDefaults = jest.fn().mockResolvedValue({ ANTIVIRUS_UNINSTALL_ON_DEACTIVATION: 'YES' });
    const logWarning = jest.fn();
    const [module] = createBuiltinAddonModules({
      setupService: setupService as never,
      readCatalogDefaults,
      logWarning,
    });

    await module.teardown({ ...base, teardownReason: 'deactivation' });
    expect(setupService.startUninstallWhenIdle).toHaveBeenCalledWith(
      expect.objectContaining(base),
      expect.any(Function),
      expect.any(Function),
    );
    expect(setupService.uninstall).not.toHaveBeenCalled();

    // A running install: the removal waits in the background; giving up is logged; the deactivation still succeeds.
    setupService.startUninstallWhenIdle.mockImplementationOnce((_ctx, _onFailure, onGiveUp) => {
      onGiveUp('Antivirus removal on deactivation given up for item item-1: a setup task still runs');

      return 'waiting';
    });
    await expect(module.teardown({ ...base, teardownReason: 'deactivation' })).resolves.toBeUndefined();
    expect(logWarning).toHaveBeenCalledWith(expect.stringContaining('given up'));

    jest.clearAllMocks();
    await module.teardown({ ...base, teardownReason: 'subscription-teardown' });
    expect(setupService.startUninstallWhenIdle).not.toHaveBeenCalled();
    expect(setupService.disableSchedule).not.toHaveBeenCalled();
  });

  it('parses admin flags case-insensitively', () => {
    expect(['true', 'TRUE', '1', 'yes', 'Yes', true].every(isTruthy)).toBe(true);
    expect(['false', '0', 'no', '', undefined, 'truthy'].some(isTruthy)).toBe(false);
  });

  it('never fails the deactivation on host errors', async () => {
    const logWarning = jest.fn();
    const [module] = createBuiltinAddonModules({ setupService: setupService as never, logWarning });

    setupService.disableSchedule.mockRejectedValueOnce(new Error('unreachable'));

    await expect(module.teardown({ ...base, teardownReason: 'deactivation' })).resolves.toBeUndefined();
    expect(logWarning).toHaveBeenCalled();
  });

  it('summarizes cached state only', async () => {
    const summariesRepository = {
      findByItemId: jest.fn().mockResolvedValue({
        installed: true,
        signatureVersion: '27500',
        signaturesUpdatedAt: new Date('2026-12-21T00:00:00Z'),
        lastScanAt: null,
        lastInfectedCount: 0,
        quarantineCount: 1,
        lastCollectedAt: new Date('2026-12-21T01:00:00Z'),
      }),
    };
    const [module] = createBuiltinAddonModules({ summariesRepository: summariesRepository as never });

    await expect(module.getServiceSummary?.({ ...base, subscriptionItemId: 'item-1' })).resolves.toEqual(
      expect.objectContaining({ installed: true, signatureVersion: '27500', quarantineCount: 1 }),
    );
  });
});
