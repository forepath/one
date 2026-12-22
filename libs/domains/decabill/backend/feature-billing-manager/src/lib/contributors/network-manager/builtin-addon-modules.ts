import type { BillingAddonModule } from '../../services/addon-module-registry.service';
import { clampContributorJobIntervalMs } from '../../utils/contributor-job.types';
import { BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES } from '../../utils/os-image.utils';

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
import type { NetworkManagerSummariesRepository } from './repositories/network-manager-summaries.repository';
import type { NetworkManagerCollectService } from './services/network-manager-collect.service';
import type { NetworkManagerService } from './services/network-manager.service';

export interface NetworkManagerModuleDeps {
  networkManager?: NetworkManagerService;
  collectService?: NetworkManagerCollectService;
  summariesRepository?: NetworkManagerSummariesRepository;
  /** Catalog add-on defaults of the module add-on (config fields), read at teardown. */
  readConfigDefaults?: (addonId: string) => Promise<Record<string, string> | null>;
}

/**
 * First-party Network Manager add-on module: firewall (ufw, firewalld or a Decabill nftables table), interfaces,
 * addresses, routes, forwarding and NAT of the service's server, every change with automatic rollback. Activation
 * installs the tooling in the background; deactivation leaves the firewall, rules and routes in effect (the tooling is
 * removed only when the catalog add-on enables it).
 */
export function createBuiltinAddonModules(deps: NetworkManagerModuleDeps = {}): BillingAddonModule[] {
  const { networkManager, collectService, summariesRepository, readConfigDefaults } = deps;

  return [
    {
      key: NETWORK_MANAGER_MODULE_KEY,
      displayName: 'Network Manager',
      // Integrated add-on: always in the catalog (active, not deletable); admins configure and attach it.
      integratedCatalogAddon: {
        key: NETWORK_MANAGER_ADDON_KEY,
        name: 'Network Manager',
        description: 'Firewall rules, interfaces, addresses, routes, forwarding and NAT with automatic rollback.',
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
      serviceTabs: [{ id: NETWORK_MANAGER_TAB_ID, label: 'Network Manager', order: 140 }],
      jobs: collectService
        ? [
            {
              key: 'collect-network',
              intervalMs: clampContributorJobIntervalMs(networkManagerCollectIntervalMs()),
              run: (ctx) => collectService.collectTenant(ctx),
            },
          ]
        : [],
      // Dependents (e.g. Interconnect) wait for the tooling: ready once installed, failed after a failed install.
      async readiness(ctx) {
        if (!networkManager || !ctx.subscriptionItemId) return 'ready';

        return await networkManager.readiness(ctx.subscriptionId, ctx.subscriptionItemId);
      },
      async provision(ctx): Promise<void> {
        // Background install: must not hold up provisioning; failures are reported as collection failures.
        await networkManager?.startProvisionInstall(ctx.subscriptionId, ctx.subscriptionItemId);
      },
      async teardown(ctx): Promise<void> {
        await networkManager?.teardown({
          subscriptionId: ctx.subscriptionId,
          itemId: ctx.subscriptionItemId,
          reason: ctx.teardownReason,
          configDefaults:
            ctx.teardownReason === 'deactivation' ? ((await readConfigDefaults?.(ctx.addonId)) ?? null) : null,
        });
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
