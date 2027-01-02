import type { NodeExecResult } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';

import {
  CONTAINER_MANAGER_MODULE_KEY,
  CONTAINER_OWNER_MODULE_PATTERN,
  CONTAINER_OWNER_REF_PATTERN,
} from '../constants/container-manager.constants';
import { SWARM_VOLUME_DELETE_CODE } from '../constants/container-swarm-volumes.constants';
import {
  SWARM_DEFAULT_NETWORK,
  SWARM_NOT_RUNNING_CODE,
  type SwarmAvailability,
  type SwarmNodeState,
  type SwarmStackState,
  type SwarmState,
} from '../constants/container-swarm.constants';
import type { SwarmStackVolumeDto, SwarmVolumeDto } from '../dto/container-swarm-volume.dto';
import type { ContainerSwarmStackEntity } from '../entities/container-swarm-stack.entity';
import type { ContainerSwarmEntity } from '../entities/container-swarm.entity';
import { ContainerSwarmNodesRepository } from '../repositories/container-swarm-nodes.repository';
import { ContainerSwarmStacksRepository } from '../repositories/container-swarm-stacks.repository';
import { ContainerSwarmsRepository } from '../repositories/container-swarms.repository';
import { shellQuote } from '../utils/container-manager-compose.utils';
import {
  ownedStackHash,
  parseSwarmRuntime,
  SWARM_NETWORK_IN_USE_EXIT_CODE,
  swarmNetworkRemoveScript,
  type SwarmServiceRuntime,
  swarmRuntimeScript,
  swarmTaskContainerScript,
} from '../utils/container-swarm-owned.utils';

import type { SwarmActor } from './container-swarm-events.service';
import { ContainerSwarmReconcilerService } from './container-swarm-reconciler.service';
import { ContainerSwarmServersService, runOnServer } from './container-swarm-servers.service';
import { ContainerSwarmStorageService } from './container-swarm-storage.service';
import {
  ContainerSwarmWorkloadsService,
  type OwnedStackInput,
  type SwarmStackOwner,
} from './container-swarm-workloads.service';
import { ContainerSwarmsService } from './container-swarms.service';

export interface SwarmInfo {
  id: string;
  userId: string;
  name: string;
  state: SwarmState;
  /** Docker runs it: stacks are deployed as soon as they are saved. */
  started: boolean;
  /** Overlay network every stack may join. */
  sharedNetwork: string;
  nodes: SwarmNodeInfo[];
}

export interface SwarmNodeInfo {
  subscriptionId: string;
  itemId: string;
  name: string | null;
  availability: SwarmAvailability;
  state: SwarmNodeState;
  /** It is in the Docker swarm. */
  joined: boolean;
}

export interface OwnedStackInfo {
  id: string;
  state: SwarmStackState;
  error: string | null;
  /** Raised with every save: tells the result of an earlier deploy from the one waited for. */
  revision: number;
  /** Volumes that wait for a decision of the customer. */
  openVolumes: number;
  /** Names of servers that could not be searched for earlier data of these volumes, e.g. because they are off. */
  uncheckedServers: string[];
  /** Of its files (see {@link ownedStackHash}): tells whether a deployment was saved before a process stopped. */
  contentHash: string;
}

const EXEC_TIMEOUT_MS = 60_000;

/**
 * Internal API for add-ons that put stacks into the swarms of a customer (e.g. the Application Store). Stacks deployed
 * here carry the caller as owner: Containers shows them, but refuses changes. They go through the same preparation as
 * any other stack: local data is pinned and never started empty, and open questions stay with the customer.
 *
 * `access` checks that a swarm belongs to the caller; everything else trusts the add-on to have done so.
 */
@Injectable()
export class ContainerSwarmModuleApi {
  constructor(
    private readonly swarms: ContainerSwarmsRepository,
    private readonly nodes: ContainerSwarmNodesRepository,
    private readonly stacks: ContainerSwarmStacksRepository,
    private readonly servers: ContainerSwarmServersService,
    private readonly swarmsService: ContainerSwarmsService,
    private readonly workloads: ContainerSwarmWorkloadsService,
    private readonly storage: ContainerSwarmStorageService,
    private readonly reconciler: ContainerSwarmReconcilerService,
  ) {}

  // ---- swarms ----

  /** The swarm, or 404 when it is not one of the customer's. */
  async access(swarmId: string, actor: SwarmActor): Promise<SwarmInfo> {
    const [info] = await this.describe([await this.swarmsService.access(swarmId, actor)]);

    return info as SwarmInfo;
  }

  async listByUser(userId: string): Promise<SwarmInfo[]> {
    return await this.describe(await this.swarms.findByUserId(userId));
  }

  /** Those that still exist. */
  async findByIds(swarmIds: readonly string[]): Promise<SwarmInfo[]> {
    return swarmIds.length === 0 ? [] : await this.describe(await this.swarms.findByIds([...new Set(swarmIds)]));
  }

  /** Id of the swarm a server belongs to (or is to become part of). */
  async swarmIdOf(itemId: string): Promise<string | null> {
    return (await this.nodes.findByItemIds([itemId]))[0]?.swarmId ?? null;
  }

  // ---- stacks ----

  /** Refuses what can never work; local data and what has to be decided about it. */
  async previewOwned(
    swarmId: string,
    owner: SwarmStackOwner,
    input: OwnedStackInput,
    actor: SwarmActor,
  ): Promise<SwarmStackVolumeDto[]> {
    assertOwner(owner);

    return (await this.workloads.previewOwned(swarmId, owner, input, actor)).volumes;
  }

  /** Saves the stack; it is deployed in the background. */
  async deployOwned(
    swarmId: string,
    owner: SwarmStackOwner,
    input: OwnedStackInput,
    actor: SwarmActor,
  ): Promise<OwnedStackInfo> {
    assertOwner(owner);

    return await this.toInfo(swarmId, await this.workloads.deployOwned(swarmId, owner, input, actor));
  }

  async redeployOwned(
    swarmId: string,
    owner: SwarmStackOwner,
    name: string,
    actor: SwarmActor,
  ): Promise<OwnedStackInfo> {
    return await this.toInfo(swarmId, await this.workloads.redeployOwned(swarmId, owner, name, actor));
  }

  /** New containers for the services that keep running. */
  async restartOwned(swarmId: string, owner: SwarmStackOwner, name: string, actor: SwarmActor): Promise<void> {
    await this.workloads.restartOwned(swarmId, owner, name, actor);
  }

  /** Data the stack leaves behind when it is removed; to be asked before. */
  async ownedVolumes(swarmId: string, owner: SwarmStackOwner, name: string, actor: SwarmActor): Promise<string[]> {
    return await this.workloads.ownedVolumes(swarmId, owner, name, actor);
  }

  /** The stack goes in the background; its data stays until it is deleted. */
  async removeOwned(swarmId: string, owner: SwarmStackOwner, name: string, actor: SwarmActor): Promise<void> {
    await this.workloads.removeOwned(swarmId, owner, name, actor);
  }

  /** Null: there is no such stack (any more). */
  async ownedStack(swarmId: string, owner: SwarmStackOwner, name: string): Promise<OwnedStackInfo | null> {
    const stack = await this.workloads.findOwned(swarmId, owner, name);

    return stack ? await this.toInfo(swarmId, stack) : null;
  }

  /** Stacks of an add-on in several swarms by its reference, for lists. */
  async ownedStacks(swarmIds: readonly string[], ownerModule: string): Promise<Map<string, OwnedStackInfo>> {
    const ids = [...new Set(swarmIds)];
    const stacks = await this.stacks.findOwned(ids, ownerModule);
    const infos = new Map<string, OwnedStackInfo>();

    for (const swarm of stacks.length > 0 ? await this.swarms.findByIds(ids) : []) {
      const open = (await this.storage.list(swarm)).filter(({ question }) => question);

      for (const stack of stacks.filter(({ swarmId }) => swarmId === swarm.id)) {
        infos.set(
          stack.ownerRef ?? '',
          infoOf(
            stack,
            open.filter((volume) => volume.services.some((s) => s.startsWith(`${stack.name}_`))),
          ),
        );
      }
    }

    return infos;
  }

  /** Deletes the data of a volume nobody uses. The caller has the customer's confirmation. Fine when it is gone. */
  async deleteReleasedVolume(swarmId: string, volumeId: string, actor: SwarmActor): Promise<void> {
    const swarm = await this.swarmsService.access(swarmId, actor);

    if (!(await this.storage.list(swarm)).some(({ id, reason }) => id === volumeId && reason !== 'deleting')) return;

    try {
      await this.workloads.deleteVolume(swarmId, volumeId, undefined, actor);
    } catch (error: unknown) {
      const answer = error instanceof ConflictException ? (error.getResponse() as Record<string, unknown>) : {};

      if (answer['code'] !== SWARM_VOLUME_DELETE_CODE) throw error;

      await this.workloads.deleteVolume(swarmId, volumeId, String(answer['confirm']), actor);
    }
  }

  /**
   * Removes a network that came with a stack (`decabill-swarm-*`). False: something still uses it. Fine when it is gone.
   */
  async removeNetwork(swarmId: string, network: string): Promise<boolean> {
    const result = await this.reconciler.onManager(swarmId, swarmNetworkRemoveScript(network));

    if (!result) throw notRunning('No manager of the swarm answers');

    if (result.code === SWARM_NETWORK_IN_USE_EXIT_CODE) return false;

    if (result.code !== 0) throw notRunning('Docker does not answer on the manager of the swarm');

    return true;
  }

  // ---- what runs ----

  /** Services of every stack, or of one; null: no manager answers. */
  async runtime(swarmId: string, stack?: string): Promise<Map<string, SwarmServiceRuntime[]> | null> {
    const result = await this.reconciler.onManager(swarmId, swarmRuntimeScript(stack));

    return result?.code === 0 ? parseSwarmRuntime(result.stdout ?? '') : null;
  }

  /** Runs a command in the running container of a service, on whichever server that is. */
  async execInService(
    swarmId: string,
    stack: string,
    service: string,
    command: readonly string[],
    options: { timeoutMs?: number } = {},
  ): Promise<Pick<NodeExecResult, 'code' | 'stdout' | 'stderr'>> {
    const found = await this.reconciler.onManager(swarmId, swarmTaskContainerScript(`${stack}_${service}`));
    const [nodeId = '', containerId = ''] = (found?.stdout ?? '').trim().split(' ');

    if (!found) throw notRunning('No manager of the swarm answers');

    if (found.code !== 0 || !/^[0-9a-f]{64}$/.test(containerId)) {
      throw notRunning(`The service ${service} does not run`);
    }

    const node = (await this.nodes.findBySwarmIds([swarmId])).find((entry) => entry.dockerNodeId === nodeId);
    const server = node ? await this.servers.find(node.subscriptionId, node.itemId) : null;

    if (!server || server.missing.includes('suspended')) {
      throw notRunning(`The server of the service ${service} cannot be used`);
    }

    return await runOnServer(this.servers, server, `docker exec ${containerId} ${command.map(shellQuote).join(' ')}`, {
      timeoutMs: options.timeoutMs ?? EXEC_TIMEOUT_MS,
    });
  }

  // ---- mapping ----

  private async toInfo(swarmId: string, stack: ContainerSwarmStackEntity): Promise<OwnedStackInfo> {
    const [swarm] = await this.swarms.findByIds([swarmId]);

    return infoOf(stack, swarm ? (await this.storage.list(swarm, stack.name)).filter(({ question }) => question) : []);
  }

  private async describe(swarms: readonly ContainerSwarmEntity[]): Promise<SwarmInfo[]> {
    const nodes = await this.nodes.findBySwarmIds(swarms.map(({ id }) => id));
    const servers = await this.servers.findAll(nodes);

    return swarms.map((swarm) => ({
      id: swarm.id,
      userId: swarm.userId,
      name: swarm.name,
      state: swarm.state,
      started: !!swarm.clusterId,
      sharedNetwork: SWARM_DEFAULT_NETWORK,
      nodes: nodes
        .filter(({ swarmId, state }) => swarmId === swarm.id && state !== 'leaving')
        .map(({ subscriptionId, itemId, availability, state, dockerNodeId }) => ({
          subscriptionId,
          itemId,
          name: servers.get(itemId)?.name ?? null,
          availability,
          state,
          joined: !!dockerNodeId,
        })),
    }));
  }
}

function infoOf(stack: ContainerSwarmStackEntity, open: readonly SwarmVolumeDto[]): OwnedStackInfo {
  return {
    id: stack.id,
    state: stack.state,
    error: stack.error,
    revision: stack.revision,
    openVolumes: open.length,
    uncheckedServers: [...new Set(open.flatMap(({ unchecked }) => unchecked.map(({ serverName }) => serverName)))],
    contentHash: ownedStackHash(stack.composeYaml, stack.envFile),
  };
}

function assertOwner({ module, ref }: SwarmStackOwner): void {
  if (
    module === CONTAINER_MANAGER_MODULE_KEY ||
    !CONTAINER_OWNER_MODULE_PATTERN.test(module) ||
    !CONTAINER_OWNER_REF_PATTERN.test(ref)
  ) {
    throw new BadRequestException('Invalid stack owner');
  }
}

function notRunning(message: string): ConflictException {
  return new ConflictException({ message, code: SWARM_NOT_RUNNING_CODE });
}

export { ownedStackHash } from '../utils/container-swarm-owned.utils';
export type { SwarmServiceRuntime } from '../utils/container-swarm-owned.utils';
export type { SwarmActor } from './container-swarm-events.service';
export type { OwnedStackInput, SwarmStackOwner } from './container-swarm-workloads.service';
