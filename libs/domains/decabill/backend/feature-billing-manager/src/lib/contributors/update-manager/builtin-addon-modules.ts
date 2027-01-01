import type { BillingAddonModule } from '../../services/addon-module-registry.service';
import { clampContributorJobIntervalMs } from '../../utils/contributor-job.types';
import { BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES } from '../../utils/os-image.utils';

import {
  DEFAULT_UPDATE_MANAGER_AUTOMATIC_MODE,
  UPDATE_MANAGER_ADDON_KEY,
  UPDATE_MANAGER_CONFIG_DEFAULT_AUTOMATIC_UPDATES,
  UPDATE_MANAGER_CONFIG_UNINSTALL_ON_DEACTIVATION,
  UPDATE_MANAGER_MODULE_KEY,
  UPDATE_MANAGER_TAB_ID,
} from './constants/update-manager.constants';
import { UPDATE_MANAGER_SETTINGS, updateManagerCheckIntervalMs } from './constants/update-manager.settings';
import type { UpdateManagerCollectService } from './services/update-manager-collect.service';
import type { UpdateManagerService } from './services/update-manager.service';

/** Detached runs end within minutes: their state is synced every minute. */
const SYNC_RUNS_INTERVAL_MS = 60_000;

export interface UpdateManagerModuleDeps {
  updateManager?: UpdateManagerService;
  collectService?: UpdateManagerCollectService;
}

/**
 * First-party Update Manager add-on module: an "Update Manager" service tab for the host's package managers (apt, dnf,
 * snap, flatpak, Homebrew). Activation installs the tooling in the background (unattended-upgrades or dnf-automatic and
 * the dnf plugins); deactivation leaves the host as it is (like the Container Manager) unless the catalog add-on says
 * "uninstall on deactivation". A subscription teardown never touches the host (the server is deleted).
 */
export function createBuiltinAddonModules(deps: UpdateManagerModuleDeps = {}): BillingAddonModule[] {
  const { updateManager, collectService } = deps;

  return [
    {
      key: UPDATE_MANAGER_MODULE_KEY,
      displayName: 'Updates',
      // Integrated add-on: always in the catalog (active, not deletable); admins configure and attach it.
      integratedCatalogAddon: {
        key: UPDATE_MANAGER_ADDON_KEY,
        name: 'Updates',
        description:
          'System updates: pending and security updates of apt, dnf, snap, flatpak and Homebrew, upgrades, packages, holds, automatic updates and reboots.',
        // apt and dnf images of the built-in provisioning (same host toolkit).
        compatibleOsImages: BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
      },
      configFields: [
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
      ],
      settings: UPDATE_MANAGER_SETTINGS,
      // Follow the notices of the add-on; checked only on services with the Alerts add-on.
      alertRules: [
        {
          key: 'reboot-required',
          name: { en: 'Reboot required', de: 'Neustart erforderlich' },
          severity: 'warning',
          condition: { type: 'notice', code: 'update_manager.reboot_required' },
        },
        {
          key: 'security-updates-pending',
          name: { en: 'Security updates pending', de: 'Sicherheitsupdates ausstehend' },
          severity: 'warning',
          condition: { type: 'notice', code: 'update_manager.security_updates_pending' },
          enabledByDefault: false,
        },
      ],
      serviceTabs: [{ id: UPDATE_MANAGER_TAB_ID, label: 'Updates', order: 130 }],
      jobs: collectService
        ? [
            {
              key: 'check-updates',
              intervalMs: clampContributorJobIntervalMs(updateManagerCheckIntervalMs()),
              run: (ctx) => collectService.checkTenant(ctx),
            },
            {
              key: 'sync-runs',
              intervalMs: SYNC_RUNS_INTERVAL_MS,
              run: (ctx) => collectService.syncRuns(ctx),
            },
          ]
        : [],
      async provision(ctx): Promise<void> {
        updateManager?.startToolingInstallInBackground({
          subscriptionId: ctx.subscriptionId,
          itemId: ctx.subscriptionItemId,
          addonId: ctx.addonId,
          automaticUpdates: ctx.configSnapshot?.[UPDATE_MANAGER_CONFIG_DEFAULT_AUTOMATIC_UPDATES],
        });
      },
      async teardown(ctx): Promise<void> {
        // Subscription teardown: the server is deleted right after, nothing to clean up on it.
        if (ctx.teardownReason !== 'deactivation') return;

        if (await updateManager?.uninstallOnDeactivationEnabled(ctx.addonId)) {
          updateManager?.startToolingUninstallInBackground({
            subscriptionId: ctx.subscriptionId,
            itemId: ctx.subscriptionItemId,
          });
        }
      },
      ...(updateManager
        ? {
            async getServiceSummary(ctx) {
              return await updateManager.getServiceSummary(ctx.subscriptionItemId);
            },
          }
        : {}),
    },
  ];
}
