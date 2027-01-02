import { ALERT_RULE_KEY_PATTERN } from '@forepath/decabill/backend/util-contributor-host';

import { createBuiltinAddonModules } from './builtin-addon-modules';

describe('Network Manager createBuiltinAddonModules', () => {
  it('is an integrated add-on with config fields, settings, tab and the built-in OS compatibility', () => {
    const [module] = createBuiltinAddonModules();

    expect(module.key).toBe('network-manager');
    expect(module.integratedCatalogAddon).toEqual(
      expect.objectContaining({
        key: 'network-manager',
        name: 'Network',
        compatibleOsImages: expect.arrayContaining(['ubuntu>=22.04', 'debian>=12']),
      }),
    );
    expect(module.serviceTabs).toEqual([{ id: 'network-manager', label: 'Network', order: 140 }]);
    expect(module.configFields?.map((field) => [field.key, field.defaultValue])).toEqual([
      ['NETWORK_CUSTOMER_ACCESS', 'write'],
      ['NETWORK_ROLLBACK_SECONDS', '120'],
      ['NETWORK_UNINSTALL_ON_DEACTIVATION', 'false'],
    ]);
    expect(module.settings?.map((setting) => setting.key)).toEqual([
      'BILLING_NETWORK_MANAGER_COLLECT_INTERVAL',
      'BILLING_NETWORK_MANAGER_COLLECT_CONCURRENCY',
      'BILLING_NETWORK_MANAGER_CHANGE_RETENTION_DAYS',
    ]);
    expect(module.jobs).toEqual([]);
    expect(module.getMetrics).toBeUndefined();
  });

  it('has the two preset pages for customers and admins', () => {
    const [module] = createBuiltinAddonModules();

    expect(module.navigationEntries?.map((entry) => `${entry.area}:${entry.id}`)).toEqual([
      'customer:firewall-presets',
      'customer:ips-presets',
      'admin:firewall-presets',
      'admin:ips-presets',
    ]);
  });

  it('declares alert rules on its own charts and notices', () => {
    const [module] = createBuiltinAddonModules();
    const rules = module.alertRules ?? [];

    expect(new Set(rules.map((rule) => rule.key)).size).toBe(rules.length);

    for (const rule of rules) {
      expect(rule.key).toMatch(ALERT_RULE_KEY_PATTERN);

      if (rule.condition.type === 'notice') {
        expect(rule.condition.code).toMatch(/^network_manager\./);
      } else {
        expect(rule.condition.dataset).toEqual(
          expect.objectContaining({ kind: 'chart', sourceKey: 'network-manager' }),
        );
      }
    }
  });

  it('collects, resumes rollouts and delivers charts; the teardown covers IDS / IPS first', async () => {
    const order: string[] = [];
    const ips = {
      getMetrics: jest.fn().mockResolvedValue([]),
      resumeRemovals: jest.fn().mockResolvedValue(undefined),
      teardown: jest.fn(async () => void order.push('ips')),
    };
    const rollout = { resumeTenant: jest.fn().mockResolvedValue(undefined) };
    const networkManager = { teardown: jest.fn(async () => void order.push('network')) };
    const [module] = createBuiltinAddonModules({
      ips: ips as never,
      rollout: rollout as never,
      collectService: { collectTenant: jest.fn() } as never,
      networkManager: networkManager as never,
    });

    expect(module.jobs?.map((job) => job.key)).toEqual(['collect-network', 'preset-rollout']);
    await module.jobs?.[1].run({} as never);
    expect(rollout.resumeTenant).toHaveBeenCalled();
    expect(ips.resumeRemovals).toHaveBeenCalled();

    const query = { from: new Date(0), to: new Date(1) } as never;

    await module.getMetrics?.({ subscriptionId: 'sub-1', subscriptionItemId: 'item-1' } as never, query);
    expect(ips.getMetrics).toHaveBeenCalledWith('sub-1', 'item-1', query);
    await module.teardown({ subscriptionId: 'sub-1', teardownReason: 'subscription-teardown' } as never);
    expect(order).toEqual(['ips', 'network']);
  });

  it('starts the install on activation and passes the teardown reason', async () => {
    const networkManager = { startProvisionInstall: jest.fn(), teardown: jest.fn() };
    const readConfigDefaults = jest.fn().mockResolvedValue({ NETWORK_UNINSTALL_ON_DEACTIVATION: 'true' });
    const collectService = { collectTenant: jest.fn() };
    const [module] = createBuiltinAddonModules({
      networkManager: networkManager as never,
      collectService: collectService as never,
      readConfigDefaults,
    });
    const ctx = {
      subscriptionId: 'sub-1',
      subscriptionItemId: 'item-1',
      addonId: 'addon-1',
      addonKey: 'network-manager',
      provider: 'hetzner',
    };

    await module.provision(ctx);
    expect(networkManager.startProvisionInstall).toHaveBeenCalledWith('sub-1', 'item-1');

    await module.teardown({ ...ctx, teardownReason: 'deactivation' });
    expect(networkManager.teardown).toHaveBeenLastCalledWith({
      subscriptionId: 'sub-1',
      itemId: 'item-1',
      reason: 'deactivation',
      configDefaults: { NETWORK_UNINSTALL_ON_DEACTIVATION: 'true' },
    });

    await module.teardown({ ...ctx, teardownReason: 'subscription-teardown' });
    expect(networkManager.teardown).toHaveBeenLastCalledWith(
      expect.objectContaining({ reason: 'subscription-teardown', configDefaults: null }),
    );
    expect(readConfigDefaults).toHaveBeenCalledTimes(1);
    expect(module.jobs?.[0]).toMatchObject({ key: 'collect-network', intervalMs: 900_000 });
  });

  it('summarizes the cached state', async () => {
    const summariesRepository = {
      findByItemId: jest.fn().mockResolvedValue({
        toolingInstalled: true,
        firewallBackend: 'ufw',
        ruleCount: 4,
        interfaceCount: 2,
        dockerDetected: false,
        lastCollectedAt: '2026-12-21T10:00:00.000Z',
      }),
    };
    const [module] = createBuiltinAddonModules({ summariesRepository: summariesRepository as never });

    await expect(
      module.getServiceSummary?.({
        subscriptionId: 's',
        subscriptionItemId: 'i',
        addonId: 'a',
        addonKey: 'k',
        provider: 'p',
      }),
    ).resolves.toEqual({
      toolingInstalled: true,
      firewallBackend: 'ufw',
      ruleCount: 4,
      interfaceCount: 2,
      lastCollectedAt: '2026-12-21T10:00:00.000Z',
    });
  });

  it('reports the readiness of the tooling (dependents wait for it)', async () => {
    const networkManager = { readiness: jest.fn().mockResolvedValue('pending') };
    const [module] = createBuiltinAddonModules({ networkManager: networkManager as never });
    const ctx = { subscriptionId: 'sub-1', addonId: 'addon-1', addonKey: 'network-manager', provider: 'hetzner' };

    await expect(module.readiness?.({ ...ctx, subscriptionItemId: 'item-1' })).resolves.toBe('pending');
    expect(networkManager.readiness).toHaveBeenCalledWith('sub-1', 'item-1');
    await expect(module.readiness?.(ctx)).resolves.toBe('ready');
  });
});
