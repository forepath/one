import { AddonModuleRegistryService } from '../../services/addon-module-registry.service';
import { resolveContributorNestImports } from '../../utils/contributor-nest-registration';

import { createBuiltinAddonModules } from './builtin-addon-modules';
import {
  DNS_MANAGER_CONFIG_ALLOW_CUSTOMER_ZONES,
  DNS_MANAGER_CONFIG_DEFAULT_ACCESS,
  DNS_MANAGER_CONFIG_RECORD_QUOTA,
  DNS_MANAGER_CONFIG_SUBDOMAIN_LIMIT,
  DNS_MANAGER_MODULE_KEY,
  DNS_MANAGER_TAB_ID,
} from './constants/dns-manager.constants';
import { DnsManagerContributorModule } from './dns-manager.contributor.module';

describe('DNS Manager contributor', () => {
  const dnsManager = {
    provisionForSubscription: jest.fn().mockResolvedValue(undefined),
    teardownForSubscription: jest.fn().mockResolvedValue(undefined),
  };
  const checks = { runTenant: jest.fn().mockResolvedValue(undefined) };

  beforeEach(() => jest.clearAllMocks());

  it('adds the DNS page for customers and the domain check job', async () => {
    const [module] = createBuiltinAddonModules({
      dnsManager: dnsManager as never,
      checks: checks as never,
    });

    expect(module.navigationEntries).toEqual([
      expect.objectContaining({ id: 'domains', area: 'customer', label: 'DNS' }),
      expect.objectContaining({ id: 'domains', area: 'admin', label: 'DNS zones' }),
    ]);
    // No own rules: shown like the entries of all other add-ons.
    expect(module.navigationEntries?.every((entry) => entry.isVisible === undefined)).toBe(true);
    await module.jobs?.[0].run({} as never);
    expect(checks.runTenant).toHaveBeenCalledTimes(1);
  });

  it('declares one add-on module with the tab and admin-only config fields', () => {
    const modules = createBuiltinAddonModules({ dnsManager: dnsManager as never });

    expect(modules.map((module) => module.key)).toEqual([DNS_MANAGER_MODULE_KEY]);
    expect(modules[0].serviceTabs).toEqual([{ id: DNS_MANAGER_TAB_ID, label: 'DNS', order: 110 }]);
    expect(modules[0].configFields?.map((field) => [field.key, field.showInOrderForm])).toEqual([
      [DNS_MANAGER_CONFIG_DEFAULT_ACCESS, false],
      [DNS_MANAGER_CONFIG_RECORD_QUOTA, false],
      [DNS_MANAGER_CONFIG_SUBDOMAIN_LIMIT, false],
      [DNS_MANAGER_CONFIG_ALLOW_CUSTOMER_ZONES, false],
    ]);
  });

  it('is an integrated add-on with a catalog seed (no plan hook)', () => {
    const [module] = createBuiltinAddonModules({ dnsManager: dnsManager as never });

    expect(module.integratedCatalogAddon).toEqual(
      expect.objectContaining({ key: DNS_MANAGER_MODULE_KEY, name: 'DNS' }),
    );
    expect(module.onPlanSaved).toBeUndefined();
  });

  it('delegates provisioning and teardown to the DNS Manager service', async () => {
    const [module] = createBuiltinAddonModules({ dnsManager: dnsManager as never });

    await module.provision?.({ subscriptionId: 'sub-1' } as never);
    await module.teardown?.({ subscriptionId: 'sub-1' } as never);

    expect(dnsManager.provisionForSubscription).toHaveBeenCalledWith('sub-1');
    expect(dnsManager.teardownForSubscription).toHaveBeenCalledWith('sub-1');
  });

  it('registers its add-on module when the contributor module initializes', () => {
    const registry = new AddonModuleRegistryService();

    new DnsManagerContributorModule(registry, dnsManager as never, checks as never).onModuleInit();

    expect(registry.get(DNS_MANAGER_MODULE_KEY)?.displayName).toBe('DNS');
  });

  it('is a first-party contributor registration like the Container Manager', () => {
    expect(resolveContributorNestImports()).toEqual(expect.arrayContaining([DnsManagerContributorModule]));
  });
});
