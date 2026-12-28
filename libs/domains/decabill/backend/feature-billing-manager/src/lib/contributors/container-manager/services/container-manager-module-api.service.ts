import { Injectable } from '@nestjs/common';

import type { NodeExecResult } from '../../../services/node-execution.service';
import type { ContainerManagerActionResponseDto, ContainerManagerNetworkDto } from '../dto/container-manager.dto';
import type { ContainerComposeProjectEntity } from '../entities/container-compose-project.entity';
import type { ComposeDeployOptions } from '../utils/container-manager-compose.utils';

import {
  ContainerManagerComposeService,
  type ComposeHostTarget,
  type ComposeOwner,
} from './container-manager-compose.service';
import { ContainerManagerService } from './container-manager.service';

export interface ContainerInventory {
  projects: Array<{ name: string; owner: string | null; running: boolean }>;
  volumes: Array<{ name: string; inUse: boolean }>;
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
    input: { name: string; composeYaml: string; env: string } & ComposeDeployOptions,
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

  /** Docker networks of the host as the Container Manager lists them (with owners; throws when not reachable). */
  async listNetworks(target: ComposeHostTarget): Promise<ContainerManagerNetworkDto[]> {
    return (await this.containerManager.listResources(target.subscriptionId, target.itemId, { asAdmin: true }))
      .networks;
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

export type { ComposeHostTarget, ComposeOwner } from './container-manager-compose.service';
