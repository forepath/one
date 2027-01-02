import {
  type AddonGuardContext,
  type AddonGuardResult,
  type BillingAddonModule,
  BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
} from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import {
  APP_STORE_ADDON_KEY,
  APP_STORE_DISPLAY_NAME,
  APP_STORE_MODULE_KEY,
} from '../constants/application-store.constants';
import { AppStoreLifecycleService } from '../services/app-store-lifecycle.service';

type TeardownContext = Parameters<NonNullable<BillingAddonModule['teardown']>>[0];

/**
 * Installs applications from signed template repositories as compose projects of Containers, with hostnames through
 * DNS and firewall openings through Network. The store owns what it creates: the projects, records and rules are
 * read-only in the other add-ons.
 */
@Injectable()
export class ApplicationStoreAddon implements BillingAddonModule {
  readonly key = APP_STORE_MODULE_KEY;
  readonly displayName = APP_STORE_DISPLAY_NAME;
  // Integrated add-on: always in the catalog (active, not deletable); admins configure and attach it.
  readonly integratedCatalogAddon: BillingAddonModule['integratedCatalogAddon'] = {
    key: APP_STORE_ADDON_KEY,
    name: APP_STORE_DISPLAY_NAME,
    description: 'Ready-made open source applications in a few clicks (Docker Compose, hostnames, generated secrets).',
    compatibleOsImages: BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
  };
  readonly guards: BillingAddonModule['guards'] = {
    canDeactivate: async (ctx: AddonGuardContext): Promise<AddonGuardResult> => await this.lifecycle.canDeactivate(ctx),
  };

  constructor(private readonly lifecycle: AppStoreLifecycleService) {}

  async provision(): Promise<void> {
    await this.lifecycle.provision();
  }

  async teardown(ctx: TeardownContext): Promise<void> {
    await this.lifecycle.teardown({
      subscriptionId: ctx.subscriptionId,
      itemId: ctx.subscriptionItemId,
      reason: ctx.teardownReason,
    });
  }
}
