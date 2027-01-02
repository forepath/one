import {
  type BillingAddonModule,
  BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
} from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import {
  DEFAULT_UPDATE_MANAGER_AUTOMATIC_MODE,
  UPDATE_MANAGER_ADDON_KEY,
  UPDATE_MANAGER_CONFIG_DEFAULT_AUTOMATIC_UPDATES,
  UPDATE_MANAGER_CONFIG_UNINSTALL_ON_DEACTIVATION,
  UPDATE_MANAGER_MODULE_KEY,
} from '../constants/update-manager.constants';
import { UpdateManagerSetupService } from '../services/update-manager-setup.service';

type Context<K extends 'provision' | 'teardown'> = Parameters<NonNullable<BillingAddonModule[K]>>[0];

/**
 * First-party Updates add-on for the package managers of a server (apt, dnf, snap, flatpak, Homebrew). Activation
 * installs the tooling in the background (unattended-upgrades or dnf-automatic and the dnf plugins); deactivation leaves
 * the server as it is unless the catalog add-on says "uninstall on deactivation". Ending the whole subscription never
 * touches the server: it is deleted.
 */
@Injectable()
export class UpdateManagerAddon implements BillingAddonModule {
  readonly key = UPDATE_MANAGER_MODULE_KEY;
  readonly displayName = 'Updates';
  // Integrated add-on: always in the catalog (active, not deletable); admins configure and attach it.
  readonly integratedCatalogAddon: BillingAddonModule['integratedCatalogAddon'] = {
    key: UPDATE_MANAGER_ADDON_KEY,
    name: 'Updates',
    description:
      'System updates: pending and security updates of apt, dnf, snap, flatpak and Homebrew, upgrades, packages, holds, automatic updates and reboots.',
    // apt and dnf images of the built-in provisioning (same host toolkit).
    compatibleOsImages: BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
  };
  readonly configFields: BillingAddonModule['configFields'] = [
    {
      key: UPDATE_MANAGER_CONFIG_DEFAULT_AUTOMATIC_UPDATES,
      label: 'Automatic updates',
      // Customers can change it on the service page at any time, so they may choose it with the order as well.
      showInOrderForm: true,
      options: [
        { value: 'security', label: 'Security updates' },
        { value: 'all', label: 'All updates' },
        { value: 'off', label: 'Off' },
      ],
      defaultValue: DEFAULT_UPDATE_MANAGER_AUTOMATIC_MODE,
    },
    {
      key: UPDATE_MANAGER_CONFIG_UNINSTALL_ON_DEACTIVATION,
      label: 'Remove the tooling from the server on deactivation (true or false)',
      showInOrderForm: false,
      defaultValue: 'false',
    },
  ];

  constructor(private readonly setup: UpdateManagerSetupService) {}

  async provision(ctx: Context<'provision'>): Promise<void> {
    this.setup.startInstall({
      subscriptionId: ctx.subscriptionId,
      itemId: ctx.subscriptionItemId,
      addonId: ctx.addonId,
      automaticUpdates: ctx.configSnapshot?.[UPDATE_MANAGER_CONFIG_DEFAULT_AUTOMATIC_UPDATES],
    });
  }

  async teardown(ctx: Context<'teardown'>): Promise<void> {
    // Subscription teardown: the server is deleted right after, nothing to clean up on it.
    if (ctx.teardownReason !== 'deactivation') return;

    if (await this.setup.isUninstallOnDeactivation(ctx.addonId)) {
      this.setup.startUninstall({ subscriptionId: ctx.subscriptionId, itemId: ctx.subscriptionItemId });
    }
  }
}
