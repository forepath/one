import { CONTAINER_MANAGER_MODULE_KEY } from '@decabill/container-manager-api';
import {
  type AddonGuardContext,
  type AddonGuardResult,
  type BillingAddonModule,
  BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
} from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { CONTAINER_MANAGER_ADDON_KEY } from '../constants/container-manager.constants';
import { SWARM_IN_USE_CODE } from '../constants/container-swarm.constants';
import { ContainerDockerService } from '../services/hosts/container-docker.service';
import { ContainerFailuresService } from '../services/hosts/container-failures.service';
import { ContainerSwarmNodesService } from '../services/swarms/container-swarm-nodes.service';
import { ContainerSwarmQueriesService } from '../services/swarms/container-swarm-queries.service';
import { ContainerSwarmTeardownService } from '../services/swarms/container-swarm-teardown.service';

type Context<K extends 'provision' | 'teardown'> = Parameters<NonNullable<BillingAddonModule[K]>>[0];

/**
 * First-party Containers add-on. Commands run through the node agent or SSH. Activation makes sure that Docker runs on
 * the server. Deactivation leaves containers and data alone and only takes the server out of its swarm.
 */
@Injectable()
export class ContainerManagerAddon implements BillingAddonModule {
  readonly key = CONTAINER_MANAGER_MODULE_KEY;
  readonly displayName = 'Containers';
  // Integrated add-on: always in the catalog (active, not deletable); admins configure and attach it.
  readonly integratedCatalogAddon: BillingAddonModule['integratedCatalogAddon'] = {
    key: CONTAINER_MANAGER_ADDON_KEY,
    name: 'Containers',
    description:
      'Compose projects, containers, images, volumes and networks of a server with usage, limits and logs, and Docker swarms across servers.',
    // Its Docker setup uses the host toolkit of the built-in provisioning (apt and dnf images).
    compatibleOsImages: BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
  };
  readonly guards = {
    canDeactivate: async (ctx: AddonGuardContext): Promise<AddonGuardResult> => {
      const swarm = await this.queries.swarmOfService({
        subscriptionId: ctx.subscriptionId,
        itemId: ctx.subscriptionItemId,
      });

      return swarm
        ? { allowed: false, code: SWARM_IN_USE_CODE, message: `The server is part of the swarm ${swarm.name}` }
        : { allowed: true };
    },
  };

  constructor(
    private readonly docker: ContainerDockerService,
    private readonly failures: ContainerFailuresService,
    private readonly queries: ContainerSwarmQueriesService,
    private readonly swarmNodes: ContainerSwarmNodesService,
    private readonly swarmTeardown: ContainerSwarmTeardownService,
  ) {}

  /**
   * Probes for Docker and installs it when missing (integrated stacks already bring it via cloud-init). In the
   * background: an install must not hold up provisioning. Failures are reported as failed collections.
   */
  async provision(ctx: Context<'provision'>): Promise<void> {
    this.docker.startEnsureDocker(ctx, (error) =>
      ctx.subscriptionItemId
        ? this.failures.notifyCollectionFailed(ctx.subscriptionId, ctx.subscriptionItemId, error)
        : undefined,
    );
  }

  async teardown(ctx: Context<'teardown'>): Promise<void> {
    if (!ctx.subscriptionItemId) return;

    // The server is deleted right after: it leaves its swarm in order while it still answers. Otherwise the guard
    // made sure it is in none, at most it was planned for one.
    if (ctx.teardownReason === 'subscription-teardown')
      await this.swarmTeardown.leaveForTeardown(ctx.subscriptionItemId);
    else await this.swarmNodes.forgetService(ctx.subscriptionItemId);
  }
}
