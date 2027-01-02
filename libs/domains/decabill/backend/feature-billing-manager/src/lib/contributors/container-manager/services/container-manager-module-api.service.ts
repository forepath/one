import type { NodeExecResult } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import type {
  ContainerManagerActionResponseDto,
  ContainerManagerContainerDto,
  ContainerManagerHostDto,
  ContainerManagerNetworkDto,
} from '../dto/container-manager.dto';
import type { ContainerComposeProjectEntity } from '../entities/container-compose-project.entity';
import type { ComposeDeployOptions } from '../utils/container-manager-compose.utils';

import {
  ContainerManagerComposeService,
  type ComposeHostTarget,
  type ComposeOwner,
  type OwnedProjectInput,
} from './container-manager-compose.service';
import { ContainerManagerService, type OwnerLookup } from './container-manager.service';

export interface ContainerInventory {
  projects: Array<{ name: string; owner: string | null; running: boolean }>;
  volumes: Array<{ name: string; inUse: boolean }>;
  /** Services of a swarm with containers on this server. */
  swarmServices: Array<{ name: string; stack: string | null; running: boolean }>;
}

const DEFAULT_EXEC_TIMEOUT_MS = 60_000;

/**
 * Internal API for add-ons that build on the Container Manager (e.g. the Application Store), like the Network
 * Manager's module API. Projects deployed here carry the caller as owner: the Container Manager lists them read-only
 * and refuses its own changes to them. No customer access checks: the calling add-on authorizes its users; the target
 * still requires a live subscription, an active Container Manager and an active, reachable service.
 */
@Injectable()
export class ContainerManagerModuleApi {
  constructor(
    private readonly containerManager: ContainerManagerService,
    private readonly compose: ContainerManagerComposeService,
  ) {}

  /**
   * How to find out whether the add-on still knows an owner of a project. Projects of add-ons that do not say so are
   * never treated as left over.
   */
  registerOwnerLookup(module: string, lookup: OwnerLookup): void {
    this.containerManager.registerOwnerLookup(module, lookup);
  }

  /** Whether the project on the server belongs to owners that do not exist any more. */
  async isLeftOver(target: ComposeHostTarget, name: string): Promise<boolean> {
    return await this.compose.isLeftOver(target, name);
  }

  /** Host target of a service (throws the Container Manager's client errors when it is not usable). */
  async target(subscriptionId: string, itemId: string): Promise<ComposeHostTarget> {
    return await this.containerManager.resolveModuleTarget(subscriptionId, itemId);
  }

  /** Runs a script on the host (node agent or SSH); `input` goes to stdin. */
  async exec(
    target: ComposeHostTarget,
    script: string,
    options: { timeoutMs?: number; input?: string } = {},
  ): Promise<NodeExecResult> {
    return await this.containerManager.runOnHost(
      target.item,
      script,
      options.timeoutMs ?? DEFAULT_EXEC_TIMEOUT_MS,
      DEFAULT_EXEC_TIMEOUT_MS,
      options.input,
    );
  }

  async deployOwned(
    target: ComposeHostTarget,
    owner: ComposeOwner,
    input: OwnedProjectInput,
    actor?: { actorUserId?: string; asAdmin?: boolean },
  ): Promise<ContainerManagerActionResponseDto> {
    return await this.compose.deployOwned(target, owner, input, actor);
  }

  async redeployOwned(
    target: ComposeHostTarget,
    owner: ComposeOwner,
    name: string,
    options: ComposeDeployOptions,
    actor?: { actorUserId?: string; asAdmin?: boolean },
  ): Promise<ContainerManagerActionResponseDto> {
    return await this.compose.redeployOwned(target, owner, name, options, actor);
  }

  async removeOwned(
    target: ComposeHostTarget,
    owner: ComposeOwner,
    name: string,
    options: { volumes?: boolean },
    actor?: { actorUserId?: string; asAdmin?: boolean },
  ): Promise<ContainerManagerActionResponseDto> {
    return await this.compose.removeOwned(target, owner, name, options, actor);
  }

  /** Docker networks (with owners) and resources of the host (throws when not reachable). */
  async hostOverview(
    target: ComposeHostTarget,
  ): Promise<{ networks: ContainerManagerNetworkDto[]; host: ContainerManagerHostDto | null }> {
    const { networks, host } = await this.containerManager.listResources(target.subscriptionId, target.itemId, {
      asAdmin: true,
    });

    return { networks, host };
  }

  /** Compose projects and volumes of the host (throws when Docker or the host is not available). */
  async inventory(subscriptionId: string, itemId: string): Promise<ContainerInventory> {
    const resources = await this.containerManager.listResources(subscriptionId, itemId, { asAdmin: true });

    return {
      projects: resources.composeProjects.map((project) => ({
        name: project.name,
        owner: project.owner?.module ?? null,
        running: project.runningCount > 0,
      })),
      volumes: resources.volumes.map((volume) => ({ name: volume.name, inUse: volume.containerIds.length > 0 })),
      swarmServices: swarmServicesOf(resources.containers),
    };
  }

  async listOwned(itemId: string, ownerModule: string): Promise<ContainerComposeProjectEntity[]> {
    return await this.compose.listOwned(itemId, ownerModule);
  }

  /** Database only, for subscription teardown (the server goes away with its containers). */
  async deleteOwnedRows(itemId: string, ownerModule: string): Promise<void> {
    await this.compose.deleteOwnedRows(itemId, ownerModule);
  }
}

function swarmServicesOf(containers: readonly ContainerManagerContainerDto[]): ContainerInventory['swarmServices'] {
  const services = new Map<string, ContainerInventory['swarmServices'][number]>();

  for (const { swarm, state } of containers) {
    if (!swarm) continue;

    const running = state === 'running' || (services.get(swarm.service)?.running ?? false);

    services.set(swarm.service, { name: swarm.service, stack: swarm.stack, running });
  }

  return [...services.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export type { ComposeHostTarget, ComposeOwner } from './container-manager-compose.service';
