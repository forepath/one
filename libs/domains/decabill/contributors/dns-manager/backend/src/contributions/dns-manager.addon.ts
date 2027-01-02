import type { BillingAddonModule } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import {
  DEFAULT_DNS_GRANT_ACCESS,
  DEFAULT_DNS_RECORD_QUOTA,
  DEFAULT_DNS_SUBDOMAIN_LIMIT,
  DNS_MANAGER_CONFIG_ALLOW_CUSTOMER_ZONES,
  DNS_MANAGER_CONFIG_DEFAULT_ACCESS,
  DNS_MANAGER_CONFIG_RECORD_QUOTA,
  DNS_MANAGER_CONFIG_SUBDOMAIN_LIMIT,
  DNS_MANAGER_MODULE_KEY,
} from '../constants/dns-manager.constants';
import { DnsGrantsService } from '../services/dns-grants.service';
import { DnsSubdomainsService } from '../services/dns-subdomains.service';

type Context<K extends 'provision' | 'teardown'> = Parameters<NonNullable<BillingAddonModule[K]>>[0];

/**
 * First-party DNS add-on. Activation creates the generated subdomains of the plan's offered zones; deactivation
 * releases subdomains (records purged) and detaches customer zones, which stay available on the "Domains" page.
 * Limits come from the catalog add-on defaults (never from order-time values).
 */
@Injectable()
export class DnsManagerAddon implements BillingAddonModule {
  readonly key = DNS_MANAGER_MODULE_KEY;
  readonly displayName = 'DNS';
  readonly serviceKinds: BillingAddonModule['serviceKinds'] = ['server', 'domain'];
  // Integrated add-on: always in the catalog (active, not deletable); admins configure and attach it.
  readonly integratedCatalogAddon: BillingAddonModule['integratedCatalogAddon'] = {
    key: DNS_MANAGER_MODULE_KEY,
    name: 'DNS',
    description: 'Subdomains of offered zones and own domains with DNS record management.',
  };
  readonly configFields: BillingAddonModule['configFields'] = [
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
  ];

  constructor(
    private readonly subdomains: DnsSubdomainsService,
    private readonly grants: DnsGrantsService,
  ) {}

  async provision(ctx: Context<'provision'>): Promise<void> {
    await this.subdomains.provisionForSubscription(ctx.subscriptionId);
  }

  async teardown(ctx: Context<'teardown'>): Promise<void> {
    await this.grants.teardownForSubscription(ctx.subscriptionId);
  }
}
