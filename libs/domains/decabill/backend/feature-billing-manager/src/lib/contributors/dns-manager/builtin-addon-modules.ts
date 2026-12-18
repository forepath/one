import type { BillingAddonModule } from '../../services/addon-module-registry.service';

import {
  DEFAULT_DNS_GRANT_ACCESS,
  DEFAULT_DNS_RECORD_QUOTA,
  DEFAULT_DNS_SUBDOMAIN_LIMIT,
  DNS_MANAGER_CONFIG_ALLOW_CUSTOMER_ZONES,
  DNS_MANAGER_CONFIG_DEFAULT_ACCESS,
  DNS_MANAGER_CONFIG_RECORD_QUOTA,
  DNS_MANAGER_CONFIG_SUBDOMAIN_LIMIT,
  DNS_MANAGER_MODULE_KEY,
  DNS_MANAGER_TAB_ID,
} from './constants/dns-manager.constants';
import type { DnsManagerService } from './services/dns-manager.service';

export interface DnsManagerModuleDeps {
  dnsManager: DnsManagerService;
}

/**
 * First-party DNS Manager add-on module: a "DNS Manager" service tab for zone grants and records. Activation creates the
 * generated subdomains of the plan's offered zones; deactivation releases subdomains (records purged) and detaches
 * customer zones. Limits come from the catalog add-on defaults (never from order-time values).
 */
export function createBuiltinAddonModules(deps: DnsManagerModuleDeps): BillingAddonModule[] {
  const { dnsManager } = deps;

  return [
    {
      key: DNS_MANAGER_MODULE_KEY,
      displayName: 'DNS Manager',
      // Integrated add-on: always in the catalog (active, not deletable); admins configure and attach it.
      integratedCatalogAddon: {
        key: DNS_MANAGER_MODULE_KEY,
        name: 'DNS Manager',
        description: 'Subdomains of offered zones and own domains with DNS record management.',
      },
      configFields: [
        {
          key: DNS_MANAGER_CONFIG_DEFAULT_ACCESS,
          label: 'Default access of new zones and subdomains (read or write)',
          showInOrderForm: false,
          defaultValue: DEFAULT_DNS_GRANT_ACCESS,
        },
        {
          key: DNS_MANAGER_CONFIG_RECORD_QUOTA,
          label: 'Maximum records per zone or subdomain',
          showInOrderForm: false,
          defaultValue: String(DEFAULT_DNS_RECORD_QUOTA),
        },
        {
          key: DNS_MANAGER_CONFIG_SUBDOMAIN_LIMIT,
          label: 'Maximum subdomains per service',
          showInOrderForm: false,
          defaultValue: String(DEFAULT_DNS_SUBDOMAIN_LIMIT),
        },
        {
          key: DNS_MANAGER_CONFIG_ALLOW_CUSTOMER_ZONES,
          label: 'Customers may add own domains (true or false)',
          showInOrderForm: false,
          defaultValue: 'false',
        },
      ],
      serviceTabs: [{ id: DNS_MANAGER_TAB_ID, label: 'DNS Manager', order: 110 }],
      async provision(ctx): Promise<void> {
        await dnsManager.provisionForSubscription(ctx.subscriptionId);
      },
      async teardown(ctx): Promise<void> {
        await dnsManager.teardownForSubscription(ctx.subscriptionId);
      },
    },
  ];
}
