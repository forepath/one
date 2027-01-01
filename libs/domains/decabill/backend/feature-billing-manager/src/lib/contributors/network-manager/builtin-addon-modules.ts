import type { BillingAddonModule } from '../../services/addon-module-registry.service';
import { clampContributorJobIntervalMs, type ContributorJobContext } from '../../utils/contributor-job.types';
import { BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES } from '../../utils/os-image.utils';

import { NETWORK_MANAGER_ALERT_RULES } from './constants/network-manager.alert-rules';
import {
  DEFAULT_NETWORK_ROLLBACK_SECONDS,
  NETWORK_MANAGER_ADDON_KEY,
  NETWORK_MANAGER_CONFIG_CUSTOMER_ACCESS,
  NETWORK_MANAGER_CONFIG_ROLLBACK_SECONDS,
  NETWORK_MANAGER_CONFIG_UNINSTALL_ON_DEACTIVATION,
  NETWORK_MANAGER_MODULE_KEY,
  NETWORK_MANAGER_TAB_ID,
} from './constants/network-manager.constants';
import { NETWORK_MANAGER_SETTINGS, networkManagerCollectIntervalMs } from './constants/network-manager.settings';
import {
  NETWORK_FIREWALL_PRESETS_PAGE_ID,
  NETWORK_IPS_PRESETS_PAGE_ID,
  NETWORK_PRESET_ROLLOUT_JOB,
} from './constants/network-presets.constants';
import { NETWORK_QUICK_SEARCH } from './network-manager.quick-search';
import type { NetworkManagerSummariesRepository } from './repositories/network-manager-summaries.repository';
import type { NetworkManagerCollectService } from './services/network-manager-collect.service';
import type { NetworkManagerIpsService } from './services/network-manager-ips.service';
import type { NetworkManagerPresetRolloutService } from './services/network-manager-preset-rollout.service';
import type { NetworkManagerService } from './services/network-manager.service';

export interface NetworkManagerModuleDeps {
  networkManager?: NetworkManagerService;
  collectService?: NetworkManagerCollectService;
  ips?: NetworkManagerIpsService;
  rollout?: NetworkManagerPresetRolloutService;
  summariesRepository?: NetworkManagerSummariesRepository;
  /** Catalog add-on defaults of the module add-on (config fields), read at teardown. */
  readConfigDefaults?: (addonId: string) => Promise<Record<string, string> | null>;
}

/** Interrupted or waiting rollouts go on within a minute; a change starts its rollout at once. */
const PRESET_ROLLOUT_INTERVAL_MS = 60_000;
/** Preset pages, for customers and admins. */
const NAVIGATION_ENTRIES: NonNullable<BillingAddonModule['navigationEntries']> = (
  ['customer', 'admin'] as const
).flatMap((area) => [
  { id: NETWORK_FIREWALL_PRESETS_PAGE_ID, area, label: 'Firewall presets', icon: 'bricks', order: 110 },
  { id: NETWORK_IPS_PRESETS_PAGE_ID, area, label: 'IDS / IPS presets', icon: 'shield-check', order: 111 },
]);

/**
 * First-party Network Manager add-on module: firewall (ufw, firewalld or a Decabill nftables table), interfaces,
 * addresses, routes, forwarding, NAT and IDS / IPS of the service's server, and presets for several servers; every change with automatic rollback. Activation
 * installs the tooling in the background; deactivation leaves the firewall, rules and routes in effect (the tooling is
 * removed only when the catalog add-on enables it).
 */
export function createBuiltinAddonModules(deps: NetworkManagerModuleDeps = {}): BillingAddonModule[] {
  const { networkManager, collectService, ips, rollout, summariesRepository, readConfigDefaults } = deps;

  return [
    {
      key: NETWORK_MANAGER_MODULE_KEY,
      displayName: 'Network',
      // Integrated add-on: always in the catalog (active, not deletable); admins configure and attach it.
      integratedCatalogAddon: {
        key: NETWORK_MANAGER_ADDON_KEY,
        name: 'Network',
        description: 'Firewall, IDS / IPS, interfaces, addresses, routes, forwarding and NAT with automatic rollback.',
        // Host scripts of the built-in provisioning toolkit (apt and dnf images).
        compatibleOsImages: BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
      },
      configFields: [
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
      ],
      settings: NETWORK_MANAGER_SETTINGS,
      quickSearch: NETWORK_QUICK_SEARCH,
      serviceTabs: [{ id: NETWORK_MANAGER_TAB_ID, label: 'Network', order: 140 }],
      navigationEntries: NAVIGATION_ENTRIES,
      alertRules: NETWORK_MANAGER_ALERT_RULES,
      jobs: [
        ...(collectService
          ? [
              {
                key: 'collect-network',
                intervalMs: clampContributorJobIntervalMs(networkManagerCollectIntervalMs()),
                run: (ctx: ContributorJobContext) => collectService.collectTenant(ctx),
              },
            ]
          : []),
        ...(rollout
          ? [
              {
                key: NETWORK_PRESET_ROLLOUT_JOB,
                intervalMs: clampContributorJobIntervalMs(PRESET_ROLLOUT_INTERVAL_MS),
                run: async () => {
                  await ips?.resumeRemovals();
                  await rollout.resumeTenant();
                },
              },
            ]
          : []),
      ],
      ...(ips
        ? {
            async getMetrics(ctx, query) {
              return await ips.getMetrics(ctx.subscriptionId, ctx.subscriptionItemId, query);
            },
          }
        : {}),
      // Dependents (e.g. Interconnect) wait for the tooling: ready once installed, failed after a failed install.
      async readiness(ctx) {
        if (!networkManager || !ctx.subscriptionItemId) return 'ready';

        return await networkManager.readiness(ctx.subscriptionId, ctx.subscriptionItemId);
      },
      async provision(ctx): Promise<void> {
        // Activated again before a waiting removal could start: the add-on keeps its IDS / IPS.
        if (ctx.subscriptionItemId) await ips?.cancelRemoval(ctx.subscriptionItemId);

        // Background install: must not hold up provisioning; failures are reported as collection failures.
        await networkManager?.startProvisionInstall(ctx.subscriptionId, ctx.subscriptionItemId);
      },
      async teardown(ctx): Promise<void> {
        const params = {
          subscriptionId: ctx.subscriptionId,
          itemId: ctx.subscriptionItemId,
          reason: ctx.teardownReason,
          configDefaults:
            ctx.teardownReason === 'deactivation' ? ((await readConfigDefaults?.(ctx.addonId)) ?? null) : null,
        };

        await ips?.teardown(params);
        await networkManager?.teardown(params);
      },
      ...(summariesRepository
        ? {
            async getServiceSummary(ctx) {
              const cached = await summariesRepository.findByItemId(ctx.subscriptionItemId);

              return {
                toolingInstalled: cached?.toolingInstalled ?? false,
                firewallBackend: cached?.firewallBackend ?? null,
                ruleCount: cached?.ruleCount ?? 0,
                interfaceCount: cached?.interfaceCount ?? 0,
                lastCollectedAt: cached?.lastCollectedAt ?? null,
              };
            },
          }
        : {}),
    },
  ];
}
