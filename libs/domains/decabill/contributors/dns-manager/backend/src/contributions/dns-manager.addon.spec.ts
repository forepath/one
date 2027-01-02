import {
  DNS_MANAGER_CONFIG_ALLOW_CUSTOMER_ZONES,
  DNS_MANAGER_CONFIG_DEFAULT_ACCESS,
  DNS_MANAGER_CONFIG_RECORD_QUOTA,
  DNS_MANAGER_CONFIG_SUBDOMAIN_LIMIT,
  DNS_MANAGER_MODULE_KEY,
} from '../constants/dns-manager.constants';

import { DnsManagerAddon } from './dns-manager.addon';

describe('DnsManagerAddon', () => {
  const subdomains = { provisionForSubscription: jest.fn().mockResolvedValue(undefined) };
  const grants = { teardownForSubscription: jest.fn().mockResolvedValue(undefined) };
  const addon = new DnsManagerAddon(subdomains as never, grants as never);

  it('has admin-only config fields', () => {
    expect(addon.key).toBe(DNS_MANAGER_MODULE_KEY);
    expect(addon.displayName).toBe('DNS');
    expect(addon.configFields?.map((field) => [field.key, field.showInOrderForm])).toEqual([
      [DNS_MANAGER_CONFIG_DEFAULT_ACCESS, false],
      [DNS_MANAGER_CONFIG_RECORD_QUOTA, false],
      [DNS_MANAGER_CONFIG_SUBDOMAIN_LIMIT, false],
      [DNS_MANAGER_CONFIG_ALLOW_CUSTOMER_ZONES, false],
    ]);
  });

  it('is an integrated add-on with a catalog seed (no plan hook)', () => {
    expect(addon.integratedCatalogAddon).toEqual(expect.objectContaining({ key: DNS_MANAGER_MODULE_KEY, name: 'DNS' }));
    expect('onPlanSaved' in addon).toBe(false);
  });

  it('delegates provisioning and teardown', async () => {
    await addon.provision({ subscriptionId: 'sub-1' } as never);
    await addon.teardown({ subscriptionId: 'sub-1' } as never);

    expect(subdomains.provisionForSubscription).toHaveBeenCalledWith('sub-1');
    expect(grants.teardownForSubscription).toHaveBeenCalledWith('sub-1');
  });
});
