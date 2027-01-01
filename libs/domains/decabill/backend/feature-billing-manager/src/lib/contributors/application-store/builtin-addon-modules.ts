import type { BillingAddonModule } from '../../services/addon-module-registry.service';
import { clampContributorJobIntervalMs } from '../../utils/contributor-job.types';
import { BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES } from '../../utils/os-image.utils';

import { APP_STORE_QUICK_SEARCH } from './application-store.quick-search';
import {
  APP_STORE_ADDON_KEY,
  APP_STORE_COLLECT_JOB,
  APP_STORE_DISPLAY_NAME,
  APP_STORE_DNS_MODULE_KEY,
  APP_STORE_INSTALLATIONS_ENTRY_ID,
  APP_STORE_MODULE_KEY,
  APP_STORE_NAVIGATION_ENTRY_ID,
  APP_STORE_NAVIGATION_ICON,
  APP_STORE_NETWORK_MODULE_KEY,
  APP_STORE_RECONCILE_JOB,
  APP_STORE_REPOSITORIES_ENTRY_ID,
  APP_STORE_REQUIRED_MODULE_KEY,
  APP_STORE_SYNC_JOB,
  APP_STORE_TAB_ID,
} from './constants/application-store.constants';
import {
  APP_STORE_SETTINGS,
  appStoreCollectIntervalMs,
  appStoreReconcileIntervalMs,
} from './constants/application-store.settings';
import type { AppStoreLifecycleService } from './services/app-store-lifecycle.service';
import type { AppStoreOperationsService } from './services/app-store-operations.service';
import type { AppStoreSwarmOperationsService } from './services/app-store-swarm-operations.service';
import type { AppStoreSyncService } from './services/app-store-sync.service';

export interface AppStoreModuleDeps {
  lifecycle?: AppStoreLifecycleService;
  sync?: AppStoreSyncService;
  runner?: AppStoreOperationsService;
  swarmRunner?: AppStoreSwarmOperationsService;
}

/** Sync job period: repositories are refreshed per their own interval; the job only checks what is due. */
const SYNC_CHECK_INTERVAL_MS = 5 * 60_000;

/**
 * First-party Application Store add-on module: installs applications from signed template repositories as compose
 * projects of the Container Manager (required), with hostnames through the DNS Manager and firewall openings through
 * the Network Manager when those are active (optional). The store owns what it creates: the projects, records and
 * rules are read-only in the other add-ons.
 */
export function createBuiltinAddonModules(deps: AppStoreModuleDeps = {}): BillingAddonModule[] {
  const { lifecycle, sync, runner, swarmRunner } = deps;

  return [
    {
      key: APP_STORE_MODULE_KEY,
      displayName: APP_STORE_DISPLAY_NAME,
      integratedCatalogAddon: {
        key: APP_STORE_ADDON_KEY,
        name: APP_STORE_DISPLAY_NAME,
        description:
          'Ready-made open source applications in a few clicks (Docker Compose, hostnames, generated secrets).',
        compatibleOsImages: BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
      },
      // Container Manager deploys the projects; Network Manager knows the server's addresses and opens public ports.
      requiredModules: [{ moduleKey: APP_STORE_REQUIRED_MODULE_KEY }, { moduleKey: APP_STORE_NETWORK_MODULE_KEY }],
      optionalModules: [{ moduleKey: APP_STORE_DNS_MODULE_KEY }],
      settings: APP_STORE_SETTINGS,
      quickSearch: APP_STORE_QUICK_SEARCH,
      serviceTabs: [{ id: APP_STORE_TAB_ID, label: 'Applications', order: 105 }],
      navigationEntries: [
        {
          id: APP_STORE_NAVIGATION_ENTRY_ID,
          area: 'customer',
          label: 'Application Store',
          icon: APP_STORE_NAVIGATION_ICON,
          order: 90,
        },
        { id: APP_STORE_INSTALLATIONS_ENTRY_ID, area: 'customer', label: 'Applications', icon: 'boxes', order: 91 },
        {
          id: APP_STORE_NAVIGATION_ENTRY_ID,
          area: 'admin',
          label: 'Application Store',
          icon: APP_STORE_NAVIGATION_ICON,
          order: 90,
        },
        { id: APP_STORE_INSTALLATIONS_ENTRY_ID, area: 'admin', label: 'Applications', icon: 'boxes', order: 91 },
        { id: APP_STORE_REPOSITORIES_ENTRY_ID, area: 'admin', label: 'Template repositories', icon: 'git', order: 92 },
      ],
      jobs: [
        ...(sync
          ? [
              {
                key: APP_STORE_SYNC_JOB,
                intervalMs: clampContributorJobIntervalMs(SYNC_CHECK_INTERVAL_MS),
                run: () => sync.syncDue(),
              },
            ]
          : []),
        ...(runner
          ? [
              {
                key: APP_STORE_RECONCILE_JOB,
                intervalMs: clampContributorJobIntervalMs(appStoreReconcileIntervalMs()),
                run: async () => {
                  await Promise.all([runner.reconcileTenant(), swarmRunner?.reconcileTenant()]);
                },
              },
            ]
          : []),
        ...(lifecycle
          ? [
              {
                key: APP_STORE_COLLECT_JOB,
                intervalMs: clampContributorJobIntervalMs(appStoreCollectIntervalMs()),
                run: async () => {
                  await Promise.all([lifecycle.collectTenant(), swarmRunner?.collectTenant()]);
                },
              },
            ]
          : []),
      ],
      ...(lifecycle
        ? {
            guards: {
              canDeactivate: (ctx) => lifecycle.canDeactivate(ctx),
            },
          }
        : {}),
      async provision(): Promise<void> {
        await lifecycle?.provision();
      },
      async teardown(ctx): Promise<void> {
        await lifecycle?.teardown({
          subscriptionId: ctx.subscriptionId,
          itemId: ctx.subscriptionItemId,
          reason: ctx.teardownReason,
        });
      },
      ...(lifecycle
        ? {
            async getServiceSummary(ctx) {
              return await lifecycle.summary(ctx.subscriptionItemId);
            },
          }
        : {}),
    },
  ];
}
