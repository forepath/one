import type { BillingAddonModule } from '../../services/addon-module-registry.service';
import { clampContributorJobIntervalMs } from '../../utils/contributor-job.types';

import { CONTAINER_MANAGER_MODULE_KEY } from './constants/container-manager.constants';
import { CONTAINER_MANAGER_SETTINGS } from './constants/container-manager.settings';
import type { ContainerStatsSummariesRepository } from './repositories/container-stats-summaries.repository';
import type { ContainerManagerCatalogService } from './services/container-manager-catalog.service';
import type { ContainerManagerCollectService } from './services/container-manager-collect.service';
import type { ContainerManagerDockerService } from './services/container-manager-docker.service';

const DEFAULT_COLLECT_INTERVAL_MS = 60_000;

/**
 * First-party Container Manager addon module.
 * Host diagnostics run over SSH from ContainerManagerService; provision makes sure Docker runs on the host, teardown is a
 * no-op (containers and data stay).
 */
export interface ContainerManagerModuleDeps {
  collectService?: ContainerManagerCollectService;
  summariesRepository?: ContainerStatsSummariesRepository;
  catalogService?: ContainerManagerCatalogService;
  dockerService?: ContainerManagerDockerService;
  /** Reports a failed Docker setup (Container Manager collection failure webhook). */
  onDockerFailure?: (subscriptionId: string, itemId: string, error: unknown) => Promise<void>;
}

export function createBuiltinAddonModules(deps: ContainerManagerModuleDeps = {}): BillingAddonModule[] {
  const { collectService, summariesRepository, catalogService, dockerService, onDockerFailure } = deps;

  return [
    {
      key: CONTAINER_MANAGER_MODULE_KEY,
      displayName: 'Container Manager',
      settings: CONTAINER_MANAGER_SETTINGS,
      serviceTabs: [
        {
          id: 'container-manager',
          label: 'Container Manager',
          order: 100,
        },
      ],
      jobs: collectService
        ? [
            {
              key: 'collect-stats',
              intervalMs: parseContainerManagerCollectIntervalMs(),
              run: (ctx) => collectService.collectTenant(ctx),
            },
          ]
        : [],
      async provision(ctx): Promise<void> {
        // Probe for Docker and install it when missing (integrated stacks already bring it via cloud-init). Runs in the
        // background: an install must not hold up provisioning; failures are reported as collection failures.
        dockerService?.startEnsureDocker(ctx, (error) =>
          ctx.subscriptionItemId ? onDockerFailure?.(ctx.subscriptionId, ctx.subscriptionItemId, error) : undefined,
        );
      },
      async teardown(): Promise<void> {
        // No remote teardown; diagnostics are read-only.
      },
      ...(catalogService
        ? {
            async onPlanSaved(ctx) {
              await catalogService.ensureForPlan(ctx.providerConfigDefaults);
            },
          }
        : {}),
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
