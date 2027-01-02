import {
  ADDON_CATALOG,
  type AddonCatalogApi,
  type AddonReadiness,
  type BillingAddonModule,
  BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import {
  DEFAULT_NETWORK_ROLLBACK_SECONDS,
  NETWORK_MANAGER_CONFIG_CUSTOMER_ACCESS,
  NETWORK_MANAGER_CONFIG_ROLLBACK_SECONDS,
  NETWORK_MANAGER_CONFIG_UNINSTALL_ON_DEACTIVATION,
  NETWORK_MANAGER_MODULE_KEY,
} from '../constants/network-manager.constants';
import { NetworkManagerIpsSetupService } from '../services/ips/network-manager-ips-setup.service';
import { NetworkManagerSetupService } from '../services/network-manager-setup.service';

type Context<K extends 'provision' | 'readiness' | 'teardown'> = Parameters<NonNullable<BillingAddonModule[K]>>[0];

/**
 * First-party Network add-on: firewall (ufw, firewalld or an own nftables table), interfaces, addresses, routes,
 * forwarding, NAT and IDS / IPS of a server, every change with automatic rollback. Activation installs the tooling in
 * the background. Deactivation leaves firewall, rules and routes in effect and only removes the tooling when the catalog
 * add-on says so.
 */
@Injectable()
export class NetworkManagerAddon implements BillingAddonModule {
  readonly key = NETWORK_MANAGER_MODULE_KEY;
  readonly displayName = 'Network';
  // Integrated add-on: always in the catalog (active, not deletable); admins configure and attach it.
  readonly integratedCatalogAddon: BillingAddonModule['integratedCatalogAddon'] = {
    key: NETWORK_MANAGER_MODULE_KEY,
    name: 'Network',
    description: 'Firewall, IDS / IPS, interfaces, addresses, routes, forwarding and NAT with automatic rollback.',
    // Host scripts of the built-in provisioning toolkit (apt and dnf images).
    compatibleOsImages: BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
  };
  readonly configFields: BillingAddonModule['configFields'] = [
    {
      key: NETWORK_MANAGER_CONFIG_CUSTOMER_ACCESS,
      label: 'Customer access (write or read)',
      showInOrderForm: false,
      defaultValue: 'write',
    },
    {
      key: NETWORK_MANAGER_CONFIG_ROLLBACK_SECONDS,
      label: 'Automatic rollback after (seconds, 60 to 600)',
      showInOrderForm: false,
      defaultValue: String(DEFAULT_NETWORK_ROLLBACK_SECONDS),
    },
    {
      key: NETWORK_MANAGER_CONFIG_UNINSTALL_ON_DEACTIVATION,
      label: 'Remove the tooling from the server on deactivation (true or false)',
      showInOrderForm: false,
      defaultValue: 'false',
    },
  ];

  constructor(
    private readonly setup: NetworkManagerSetupService,
    private readonly ipsSetup: NetworkManagerIpsSetupService,
    @Inject(ADDON_CATALOG) private readonly catalog: AddonCatalogApi,
  ) {}

  /** Add-ons that build on Network wait for the tooling. */
  async readiness(ctx: Context<'readiness'>): Promise<AddonReadiness> {
    return ctx.subscriptionItemId ? await this.setup.getReadiness(ctx.subscriptionId, ctx.subscriptionItemId) : 'ready';
  }

  async provision(ctx: Context<'provision'>): Promise<void> {
    // Activated again before a waiting removal could start: the add-on keeps its IDS / IPS.
    if (ctx.subscriptionItemId) await this.ipsSetup.cancelRemoval(ctx.subscriptionItemId);

    // In the background, so it does not hold up provisioning. Failures are reported as failed collections.
    await this.setup.startProvisionInstall(ctx.subscriptionId, ctx.subscriptionItemId);
  }

  async teardown(ctx: Context<'teardown'>): Promise<void> {
    const addon = ctx.teardownReason === 'deactivation' ? await this.catalog.findById(ctx.addonId) : null;
    const params = {
      subscriptionId: ctx.subscriptionId,
      itemId: ctx.subscriptionItemId,
      reason: ctx.teardownReason,
      configDefaults: addon?.configDefaultValues ?? null,
    };

    await this.ipsSetup.teardown(params);
    await this.setup.teardown(params);
  }
}
