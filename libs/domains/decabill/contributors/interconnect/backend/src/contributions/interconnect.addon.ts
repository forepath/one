import {
  ADDON_CATALOG,
  type AddonCatalogApi,
  type AddonReadiness,
  type BillingAddonModule,
  BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import {
  DEFAULT_INTERCONNECT_CUSTOMER_ACCESS,
  INTERCONNECT_ADDON_KEY,
  INTERCONNECT_CONFIG_CUSTOMER_ACCESS,
  INTERCONNECT_CONFIG_UNINSTALL_ON_DEACTIVATION,
  INTERCONNECT_DISPLAY_NAME,
  INTERCONNECT_MODULE_KEY,
} from '../constants/interconnect.constants';
import { InterconnectLifecycleService } from '../services/interconnect-lifecycle.service';

type Context<K extends 'provision' | 'readiness' | 'teardown'> = Parameters<NonNullable<BillingAddonModule[K]>>[0];

/**
 * Private networks across the servers of a customer: WireGuard, GRE, gretap or VXLAN links, static or dynamic routing,
 * external devices and peerings with other customers. A server joins in the background, once Network is ready on it.
 * Billing is per service. Networks are free and limited by settings.
 */
@Injectable()
export class InterconnectAddon implements BillingAddonModule {
  readonly key = INTERCONNECT_MODULE_KEY;
  readonly displayName = INTERCONNECT_DISPLAY_NAME;
  // Integrated add-on: always in the catalog (active, not deletable); admins configure and attach it.
  readonly integratedCatalogAddon: BillingAddonModule['integratedCatalogAddon'] = {
    key: INTERCONNECT_ADDON_KEY,
    name: INTERCONNECT_DISPLAY_NAME,
    description:
      'Private networks between your servers and devices (mesh, hub and spoke, peering), encrypted by default.',
    compatibleOsImages: BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
  };
  readonly configFields: BillingAddonModule['configFields'] = [
    {
      key: INTERCONNECT_CONFIG_CUSTOMER_ACCESS,
      label: 'Customer access (write or read)',
      showInOrderForm: false,
      defaultValue: DEFAULT_INTERCONNECT_CUSTOMER_ACCESS,
    },
    {
      key: INTERCONNECT_CONFIG_UNINSTALL_ON_DEACTIVATION,
      label: 'Remove the tooling from the server on deactivation (true or false)',
      showInOrderForm: false,
      defaultValue: 'false',
    },
  ];
  readonly guards: BillingAddonModule['guards'] = {
    canDeactivate: async (ctx) => await this.lifecycle.canDeactivate(ctx),
  };

  constructor(
    private readonly lifecycle: InterconnectLifecycleService,
    @Inject(ADDON_CATALOG) private readonly catalog: AddonCatalogApi,
  ) {}

  async readiness(ctx: Context<'readiness'>): Promise<AddonReadiness> {
    return ctx.subscriptionItemId ? await this.lifecycle.readiness(ctx.subscriptionItemId) : 'ready';
  }

  /** In the background, because the installation of Network can take longer than an order. */
  async provision(ctx: Context<'provision'>): Promise<void> {
    await this.lifecycle.provision(ctx.subscriptionId, ctx.subscriptionItemId);
  }

  async teardown(ctx: Context<'teardown'>): Promise<void> {
    const addon = ctx.teardownReason === 'deactivation' ? await this.catalog.findById(ctx.addonId) : null;

    await this.lifecycle.teardown({
      subscriptionId: ctx.subscriptionId,
      itemId: ctx.subscriptionItemId,
      reason: ctx.teardownReason,
      configDefaults: addon?.configDefaultValues ?? null,
    });
  }
}
