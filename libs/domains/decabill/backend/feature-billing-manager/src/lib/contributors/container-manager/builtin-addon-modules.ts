import type { AddonGuardContext, BillingAddonModule } from '../../services/addon-module-registry.service';
import type { AddonNavigationVisibilityContext } from '../../utils/addon-navigation.utils';
import { clampContributorJobIntervalMs, type ContributorJobContext } from '../../utils/contributor-job.types';
import { BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES } from '../../utils/os-image.utils';

import { CONTAINER_MANAGER_ADDON_KEY, CONTAINER_MANAGER_MODULE_KEY } from './constants/container-manager.constants';
import { CONTAINER_MANAGER_SETTINGS } from './constants/container-manager.settings';
import {
  SWARM_NOTICE_VOLUME_MISSING,
  SWARM_NOTICE_VOLUME_OUTDATED,
  SWARM_NOTICE_VOLUME_WAITING,
} from './constants/container-swarm-volumes.constants';
import {
  SWARM_IN_USE_CODE,
  SWARM_INTERCONNECT_MODULE_KEY,
  SWARM_NAVIGATION_ENTRY_ID,
  SWARM_NAVIGATION_ICON,
  SWARM_NOTICE_MAJORITY,
  SWARM_NOTICE_NODE,
  SWARM_NOTICE_STACK,
  SWARM_NOTICE_UNREACHABLE,
  SWARM_RECONCILE_JOB,
} from './constants/container-swarm.constants';
import { CONTAINER_QUICK_SEARCH } from './container-manager.quick-search';
import type { ContainerStatsSummariesRepository } from './repositories/container-stats-summaries.repository';
import type { ContainerAlertDatasetsService } from './services/container-alert-datasets.service';
import type { ContainerManagerCollectService } from './services/container-manager-collect.service';
import type { ContainerManagerDockerService } from './services/container-manager-docker.service';
import type { ContainerSwarmReconcilerService } from './services/container-swarm-reconciler.service';
import type { ContainerSwarmsService } from './services/container-swarms.service';

const DEFAULT_COLLECT_INTERVAL_MS = 60_000;
const SWARM_RECONCILE_INTERVAL_MS = 60_000;

/**
 * First-party Container Manager addon module.
 * Host diagnostics run through the node agent or SSH; provision makes sure Docker runs on the host. Teardown leaves
 * containers and data alone and only takes the server out of its swarm.
 */
export interface ContainerManagerModuleDeps {
  collectService?: ContainerManagerCollectService;
  summariesRepository?: ContainerStatsSummariesRepository;
  dockerService?: ContainerManagerDockerService;
  swarms?: ContainerSwarmsService;
  swarmReconciler?: ContainerSwarmReconcilerService;
  alertDatasets?: ContainerAlertDatasetsService;
  /** Reports a failed Docker setup (Container Manager collection failure webhook). */
  onDockerFailure?: (subscriptionId: string, itemId: string, error: unknown) => Promise<void>;
}

export function createBuiltinAddonModules(deps: ContainerManagerModuleDeps = {}): BillingAddonModule[] {
  const {
    collectService,
    summariesRepository,
    dockerService,
    swarms,
    swarmReconciler,
    alertDatasets,
    onDockerFailure,
  } = deps;

  return [
    {
      key: CONTAINER_MANAGER_MODULE_KEY,
      displayName: 'Containers',
      // Integrated add-on: always in the catalog (active, not deletable); admins configure and attach it.
      integratedCatalogAddon: {
        key: CONTAINER_MANAGER_ADDON_KEY,
        name: 'Containers',
        description:
          'Compose projects, containers, images, volumes and networks of a server with usage, limits and logs, and Docker swarms across servers.',
        // Its Docker setup uses the host toolkit of the built-in provisioning (apt and dnf images).
        compatibleOsImages: BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
      },
      settings: CONTAINER_MANAGER_SETTINGS,
      // Swarms run over an Interconnect network; everything else works without it.
      optionalModules: [{ moduleKey: SWARM_INTERCONNECT_MODULE_KEY }],
      ...(swarms
        ? {
            guards: {
              canDeactivate: async (ctx: AddonGuardContext) => {
                const swarm = await swarms.swarmOfService({
                  subscriptionId: ctx.subscriptionId,
                  itemId: ctx.subscriptionItemId,
                });

                return swarm
                  ? {
                      allowed: false,
                      code: SWARM_IN_USE_CODE,
                      message: `The server is part of the swarm ${swarm.name}`,
                    }
                  : { allowed: true };
              },
            },
            navigationEntries: (['customer', 'admin'] as const).map((area) => ({
              id: SWARM_NAVIGATION_ENTRY_ID,
              area,
              label: 'Swarms',
              icon: SWARM_NAVIGATION_ICON,
              order: 110,
              isVisible: (ctx: AddonNavigationVisibilityContext) =>
                area === 'customer' ? swarms.isVisible(ctx.userId) : swarms.isVisible(),
            })),
          }
        : {}),
      ...(alertDatasets ? { alertDatasets } : {}),
      alertRules: [
        {
          key: 'swarm-unreachable',
          name: { en: 'Swarm cannot be managed', de: 'Swarm nicht verwaltbar' },
          severity: 'danger',
          condition: { type: 'notice', code: SWARM_NOTICE_UNREACHABLE },
        },
        {
          key: 'swarm-node-problem',
          name: { en: 'Server has a problem in the swarm', de: 'Server hat ein Problem im Swarm' },
          severity: 'warning',
          condition: { type: 'notice', code: SWARM_NOTICE_NODE },
        },
        {
          key: 'swarm-stack-failed',
          name: { en: 'Stack could not be deployed', de: 'Stack konnte nicht bereitgestellt werden' },
          severity: 'warning',
          condition: { type: 'notice', code: SWARM_NOTICE_STACK },
        },
        {
          key: 'swarm-last-manager',
          name: { en: 'Last manager of the swarm was cancelled', de: 'Letzter Manager des Swarms gekündigt' },
          severity: 'warning',
          condition: { type: 'notice', code: SWARM_NOTICE_MAJORITY },
        },
        {
          key: 'swarm-volume-waiting',
          name: {
            en: 'Service waits for the server with its data',
            de: 'Dienst wartet auf den Server mit seinen Daten',
          },
          severity: 'warning',
          condition: { type: 'notice', code: SWARM_NOTICE_VOLUME_WAITING },
        },
        {
          key: 'swarm-volume-missing',
          name: { en: 'Data of a swarm service is missing', de: 'Daten eines Swarm-Dienstes fehlen' },
          severity: 'danger',
          condition: { type: 'notice', code: SWARM_NOTICE_VOLUME_MISSING },
        },
        {
          key: 'swarm-volume-outdated',
          name: { en: 'Data of a swarm service is outdated', de: 'Daten eines Swarm-Dienstes sind veraltet' },
          severity: 'danger',
          condition: { type: 'notice', code: SWARM_NOTICE_VOLUME_OUTDATED },
        },
      ],
      quickSearch: CONTAINER_QUICK_SEARCH,
      serviceTabs: [
        {
          id: 'container-manager',
          label: 'Containers',
          order: 100,
        },
      ],
      jobs: [
        ...(collectService
          ? [
              {
                key: 'collect-stats',
                intervalMs: parseContainerManagerCollectIntervalMs(),
                run: (ctx: ContributorJobContext) => collectService.collectTenant(ctx),
              },
            ]
          : []),
        ...(swarmReconciler
          ? [
              {
                key: SWARM_RECONCILE_JOB,
                intervalMs: clampContributorJobIntervalMs(SWARM_RECONCILE_INTERVAL_MS),
                run: () => swarmReconciler.reconcileTenant(),
              },
            ]
          : []),
      ],
      async provision(ctx): Promise<void> {
        // Probe for Docker and install it when missing (integrated stacks already bring it via cloud-init). Runs in the
        // background: an install must not hold up provisioning; failures are reported as collection failures.
        dockerService?.startEnsureDocker(ctx, (error) =>
          ctx.subscriptionItemId ? onDockerFailure?.(ctx.subscriptionId, ctx.subscriptionItemId, error) : undefined,
        );
      },
      async teardown(ctx): Promise<void> {
        if (!ctx.subscriptionItemId) return;

        // The server is deleted right after: it leaves its swarm in order while it still answers. Otherwise the guard
        // made sure it is in none, at most it was planned for one.
        if (ctx.teardownReason === 'subscription-teardown')
          await swarmReconciler?.leaveForTeardown(ctx.subscriptionItemId);
        else await swarms?.forgetService(ctx.subscriptionItemId);
      },
      ...(summariesRepository
        ? {
            async getServiceSummary(ctx) {
              const cached = await summariesRepository.findByItemId(ctx.subscriptionItemId);

              return {
                containerCount: cached?.containerCount ?? 0,
                healthyCount: cached?.healthyCount ?? 0,
                lastCollectedAt: cached?.lastCollectedAt ?? null,
              };
            },
          }
        : {}),
    },
  ];
}

function parseContainerManagerCollectIntervalMs(): number {
  const raw = process.env.BILLING_CONTAINER_MANAGER_COLLECT_INTERVAL?.trim();
  const parsed = raw ? Number.parseInt(raw, 10) : DEFAULT_COLLECT_INTERVAL_MS;

  return clampContributorJobIntervalMs(Number.isFinite(parsed) ? parsed : DEFAULT_COLLECT_INTERVAL_MS);
}
