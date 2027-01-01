import type { AddonGuardContext, BillingAddonModule } from '../../services/addon-module-registry.service';
import { clampContributorJobIntervalMs } from '../../utils/contributor-job.types';
import { BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES } from '../../utils/os-image.utils';

import {
  DEFAULT_INTERCONNECT_CUSTOMER_ACCESS,
  INTERCONNECT_ADDON_KEY,
  INTERCONNECT_COLLECT_JOB,
  INTERCONNECT_CONFIG_CUSTOMER_ACCESS,
  INTERCONNECT_CONFIG_UNINSTALL_ON_DEACTIVATION,
  INTERCONNECT_DISPLAY_NAME,
  INTERCONNECT_MODULE_KEY,
  INTERCONNECT_NOTICE_JOIN_FAILED,
  INTERCONNECT_NOTICE_LINK_DOWN,
  INTERCONNECT_NAVIGATION_ENTRY_ID,
  INTERCONNECT_NAVIGATION_ICON,
  INTERCONNECT_RECONCILE_JOB,
  INTERCONNECT_REQUIRED_MODULE_KEY,
  INTERCONNECT_TAB_ID,
} from './constants/interconnect.constants';
import {
  INTERCONNECT_SETTINGS,
  interconnectCollectIntervalMs,
  interconnectReconcileIntervalMs,
} from './constants/interconnect.settings';
import { INTERCONNECT_QUICK_SEARCH } from './interconnect.quick-search';
import type { InterconnectCollectService } from './services/interconnect-collect.service';
import type { InterconnectLifecycleService } from './services/interconnect-lifecycle.service';
import type { InterconnectReconcilerService } from './services/interconnect-reconciler.service';

export interface InterconnectModuleDeps {
  lifecycle?: InterconnectLifecycleService;
  reconciler?: InterconnectReconcilerService;
  collectService?: InterconnectCollectService;
  /** Catalog add-on defaults of the module add-on (config fields), read at teardown. */
  readConfigDefaults?: (addonId: string) => Promise<Record<string, string> | null>;
}

/**
 * First-party Interconnect add-on module: private networks across a customer's servers (WireGuard, GRE, gretap or
 * VXLAN links, static or dynamic routing, external WireGuard devices, cross-customer peering). Requires the Network
 * Manager on the same service (firewall openings, forwarding, change pipeline). Activation joins in the background
 * once the Network Manager is ready; billing is per service, networks are free (capped by settings).
 */
export function createBuiltinAddonModules(deps: InterconnectModuleDeps = {}): BillingAddonModule[] {
  const { lifecycle, reconciler, collectService, readConfigDefaults } = deps;

  return [
    {
      key: INTERCONNECT_MODULE_KEY,
      displayName: INTERCONNECT_DISPLAY_NAME,
      integratedCatalogAddon: {
        key: INTERCONNECT_ADDON_KEY,
        name: INTERCONNECT_DISPLAY_NAME,
        description:
          'Private networks between your servers and devices (mesh, hub and spoke, peering), encrypted by default.',
        compatibleOsImages: BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
      },
      requiredModules: [{ moduleKey: INTERCONNECT_REQUIRED_MODULE_KEY }],
      ...(lifecycle ? { guards: { canDeactivate: (ctx: AddonGuardContext) => lifecycle.canDeactivate(ctx) } } : {}),
      configFields: [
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
      ],
      settings: INTERCONNECT_SETTINGS,
      // Follow the notices of the add-on; checked only on services with the Alerts add-on.
      alertRules: [
        {
          key: 'link-down',
          name: { en: 'Interconnect link down', de: 'Interconnect-Verbindung unterbrochen' },
          severity: 'warning',
          condition: { type: 'notice', code: INTERCONNECT_NOTICE_LINK_DOWN },
        },
        {
          key: 'join-failed',
          name: { en: 'Interconnect setup failed', de: 'Interconnect-Einrichtung fehlgeschlagen' },
          severity: 'warning',
          condition: { type: 'notice', code: INTERCONNECT_NOTICE_JOIN_FAILED },
          enabledByDefault: false,
        },
      ],
      quickSearch: INTERCONNECT_QUICK_SEARCH,
      serviceTabs: [{ id: INTERCONNECT_TAB_ID, label: INTERCONNECT_DISPLAY_NAME, order: 150 }],
      navigationEntries: [
        {
          id: INTERCONNECT_NAVIGATION_ENTRY_ID,
          area: 'customer',
          label: 'Networks',
          icon: INTERCONNECT_NAVIGATION_ICON,
          order: 100,
        },
        {
          id: INTERCONNECT_NAVIGATION_ENTRY_ID,
          area: 'admin',
          label: 'Networks',
          icon: INTERCONNECT_NAVIGATION_ICON,
          order: 100,
        },
      ],
      jobs: [
        ...(reconciler
          ? [
              {
                key: INTERCONNECT_RECONCILE_JOB,
                intervalMs: clampContributorJobIntervalMs(interconnectReconcileIntervalMs()),
                run: () => reconciler.reconcileTenant(),
              },
            ]
          : []),
        ...(collectService
          ? [
              {
                key: INTERCONNECT_COLLECT_JOB,
                intervalMs: clampContributorJobIntervalMs(interconnectCollectIntervalMs()),
                run: (ctx: Parameters<InterconnectCollectService['collectTenant']>[0]) =>
                  collectService.collectTenant(ctx),
              },
            ]
          : []),
      ],
      async readiness(ctx) {
        if (!lifecycle || !ctx.subscriptionItemId) return 'ready';

        return await lifecycle.readiness(ctx.subscriptionItemId);
      },
      async provision(ctx): Promise<void> {
        // Non-blocking: the join waits for the Network Manager's readiness in the background.
        await lifecycle?.provision(ctx.subscriptionId, ctx.subscriptionItemId);
      },
      async teardown(ctx): Promise<void> {
        await lifecycle?.teardown({
          subscriptionId: ctx.subscriptionId,
          itemId: ctx.subscriptionItemId,
          reason: ctx.teardownReason,
          configDefaults:
            ctx.teardownReason === 'deactivation' ? ((await readConfigDefaults?.(ctx.addonId)) ?? null) : null,
        });
      },
      ...(lifecycle
        ? {
            async getServiceSummary(ctx) {
              return await lifecycle.summary(ctx.subscriptionItemId);
            },
          }
        : {}),
      ...(collectService
        ? {
            async getMetrics(ctx, query) {
              return await collectService.getMetrics(ctx.subscriptionId, ctx.subscriptionItemId, query);
            },
          }
        : {}),
    },
  ];
}
