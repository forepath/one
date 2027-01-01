import type { BillingAddonModule } from '../../services/addon-module-registry.service';
import { clampContributorJobIntervalMs } from '../../utils/contributor-job.types';

import {
  DEFAULT_DNS_GRANT_ACCESS,
  DEFAULT_DNS_RECORD_QUOTA,
  DEFAULT_DNS_SUBDOMAIN_LIMIT,
  DNS_MANAGER_CHECK_INTERVAL_MS,
  DNS_MANAGER_CHECK_JOB,
  DNS_MANAGER_CONFIG_ALLOW_CUSTOMER_ZONES,
  DNS_MANAGER_CONFIG_DEFAULT_ACCESS,
  DNS_MANAGER_CONFIG_RECORD_QUOTA,
  DNS_MANAGER_CONFIG_SUBDOMAIN_LIMIT,
  DNS_MANAGER_MODULE_KEY,
  DNS_MANAGER_NAVIGATION_ENTRY_ID,
  DNS_MANAGER_NAVIGATION_ICON,
  DNS_MANAGER_TAB_ID,
} from './constants/dns-manager.constants';
import { DNS_MANAGER_SETTINGS } from './constants/dns-manager.settings';
import { DNS_QUICK_SEARCH } from './dns-manager.quick-search';
import type { DnsDomainChecksService } from './services/dns-domain-checks.service';
import type { DnsDomainsService } from './services/dns-domains.service';
import type { DnsManagerService } from './services/dns-manager.service';

export interface DnsManagerModuleDeps {
  dnsManager: DnsManagerService;
  domains?: DnsDomainsService;
  checks?: DnsDomainChecksService;
}

/**
 * First-party DNS Manager add-on module: a "DNS Manager" service tab for zone grants and records. Activation creates the
 * generated subdomains of the plan's offered zones; deactivation releases subdomains (records purged) and detaches
 * customer zones, which stay available on the "Domains" page. Limits come from the catalog add-on defaults (never from order-time values).
 */
export function createBuiltinAddonModules(deps: DnsManagerModuleDeps): BillingAddonModule[] {
  const { dnsManager, domains, checks } = deps;

  return [
    {
      key: DNS_MANAGER_MODULE_KEY,
      displayName: 'DNS',
      serviceKinds: ['server', 'domain'],
      // Integrated add-on: always in the catalog (active, not deletable); admins configure and attach it.
      integratedCatalogAddon: {
        key: DNS_MANAGER_MODULE_KEY,
        name: 'DNS',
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
      settings: DNS_MANAGER_SETTINGS,
      quickSearch: DNS_QUICK_SEARCH,
      serviceTabs: [{ id: DNS_MANAGER_TAB_ID, label: 'DNS', order: 110 }],
      navigationEntries: domains
        ? [
            {
              id: DNS_MANAGER_NAVIGATION_ENTRY_ID,
              area: 'customer',
              label: 'DNS',
              icon: DNS_MANAGER_NAVIGATION_ICON,
              order: 99,
              isVisible: (ctx) => domains.isVisible(ctx.userId),
            },
            {
              id: DNS_MANAGER_NAVIGATION_ENTRY_ID,
              area: 'admin',
              label: 'DNS zones',
              icon: DNS_MANAGER_NAVIGATION_ICON,
              order: 99,
              // Zones can exist before a service uses the add-on.
              isVisible: async (ctx) => ctx.isAdmin && (await domains.hasZones()),
            },
          ]
        : [],
      jobs: checks
        ? [
            {
              key: DNS_MANAGER_CHECK_JOB,
              intervalMs: clampContributorJobIntervalMs(DNS_MANAGER_CHECK_INTERVAL_MS),
              run: () => checks.runTenant(),
            },
          ]
        : [],
      async provision(ctx): Promise<void> {
        await dnsManager.provisionForSubscription(ctx.subscriptionId);
      },
      async teardown(ctx): Promise<void> {
        await dnsManager.teardownForSubscription(ctx.subscriptionId);
      },
    },
  ];
}
