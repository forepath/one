import {
  CONTAINER_MANAGER_MODULE_KEY,
  type ContainerProjectOwner,
  type ContainerSwarmsApi,
  type OwnedStackInfo,
  type OwnedStackInput,
  SWARM_DEFAULT_NETWORK,
  type SwarmActor,
  type SwarmInfo,
  type SwarmServiceRuntime,
} from '@decabill/container-manager-api';
import { shellQuote } from '@forepath/decabill/backend/util-addon-scripts';
import type { NodeExecResult } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';

import {
  CONTAINER_OWNER_MODULE_PATTERN,
  CONTAINER_OWNER_REF_PATTERN,
} from '../../constants/container-manager.constants';
import { SWARM_VOLUME_DELETE_CODE } from '../../constants/container-swarm-volumes.constants';
import { SWARM_NOT_RUNNING_CODE } from '../../constants/container-swarm.constants';
import { SWARM_NETWORK_IN_USE_EXIT_CODE } from '../../constants/swarm-exit-codes.constants';
import type { SwarmStackVolumeDto, SwarmVolumeDto } from '../../dto/container-swarm-volume.dto';
import type { ContainerSwarmStackEntity } from '../../entities/container-swarm-stack.entity';
import type { ContainerSwarmEntity } from '../../entities/container-swarm.entity';
import { ContainerSwarmNodesRepository } from '../../repositories/container-swarm-nodes.repository';
import { ContainerSwarmStacksRepository } from '../../repositories/container-swarm-stacks.repository';
import { ContainerSwarmsRepository } from '../../repositories/container-swarms.repository';
import { ownedStackHash } from '../../utils/swarms/owned-stack-hash.utils';
import { swarmNetworkRemoveScript, swarmTaskContainerScript } from '../../utils/swarms/owned-stack-scripts.utils';
import { runOnServer } from '../../utils/swarms/run-on-server.utils';
import { parseSwarmRuntime, swarmRuntimeScript } from '../../utils/swarms/swarm-runtime.utils';
import { ContainerSwarmOwnedStacksService } from '../stacks/container-swarm-owned-stacks.service';
import { ContainerSwarmAccessService } from '../swarms/container-swarm-access.service';
import { ContainerSwarmManagersService } from '../swarms/container-swarm-managers.service';
import { ContainerSwarmServersService } from '../swarms/container-swarm-servers.service';
import { ContainerSwarmVolumeActionsService } from '../volumes/container-swarm-volume-actions.service';
import { ContainerSwarmVolumeQueriesService } from '../volumes/container-swarm-volume-queries.service';

const EXEC_TIMEOUT_MS = 60_000;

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

function assertOwner({ module, ref }: ContainerProjectOwner): void {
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

/** Swarms and stacks for other add-ons. Only `getSwarm` checks that a swarm belongs to the caller. */
@Injectable()
export class ContainerSwarmsApiService implements ContainerSwarmsApi {
  constructor(
    private readonly swarms: ContainerSwarmsRepository,
    private readonly nodes: ContainerSwarmNodesRepository,
    private readonly stacks: ContainerSwarmStacksRepository,
    private readonly servers: ContainerSwarmServersService,
    private readonly swarmAccess: ContainerSwarmAccessService,
    private readonly ownedStacks: ContainerSwarmOwnedStacksService,
    private readonly volumeQueries: ContainerSwarmVolumeQueriesService,
    private readonly volumeActions: ContainerSwarmVolumeActionsService,
    private readonly managers: ContainerSwarmManagersService,
  ) {}

  /** The swarm, or 404 when it is not one of the customer's. */
  async getSwarm(swarmId: string, actor: SwarmActor): Promise<SwarmInfo> {
    const [info] = await this.describe([await this.swarmAccess.access(swarmId, actor)]);

    return info as SwarmInfo;
  }

  async listByUser(userId: string): Promise<SwarmInfo[]> {
    return await this.describe(await this.swarms.listByUserId(userId));
  }

  /** Those that still exist. */
  async listByIds(swarmIds: readonly string[]): Promise<SwarmInfo[]> {
    return swarmIds.length === 0 ? [] : await this.describe(await this.swarms.listByIds([...new Set(swarmIds)]));
  }

  /** Refuses what can never work; local data and what has to be decided about it. */
  async previewOwned(
    swarmId: string,
    owner: ContainerProjectOwner,
    input: OwnedStackInput,
    actor: SwarmActor,
  ): Promise<SwarmStackVolumeDto[]> {
    assertOwner(owner);

    return (await this.ownedStacks.previewOwned(swarmId, owner, input, actor)).volumes;
  }

  hashFiles(composeYaml: string, env: string | null | undefined): string {
    return ownedStackHash(composeYaml, env);
  }

  /** Saves the stack; it is deployed in the background. */
  async deployOwned(
    swarmId: string,
    owner: ContainerProjectOwner,
    input: OwnedStackInput,
    actor: SwarmActor,
  ): Promise<OwnedStackInfo> {
    assertOwner(owner);

    return await this.toInfo(swarmId, await this.ownedStacks.deployOwned(swarmId, owner, input, actor));
  }

  /** New containers for the services that keep running. */
  async restartOwned(swarmId: string, owner: ContainerProjectOwner, name: string, actor: SwarmActor): Promise<void> {
    await this.ownedStacks.restartOwned(swarmId, owner, name, actor);
  }

  /** Data the stack leaves behind when it is removed; to be asked before. */
  async listOwnedVolumes(
    swarmId: string,
    owner: ContainerProjectOwner,
    name: string,
    actor: SwarmActor,
  ): Promise<string[]> {
    return await this.ownedStacks.listOwnedVolumes(swarmId, owner, name, actor);
  }

  /** The stack goes in the background; its data stays until it is deleted. */
  async removeOwned(swarmId: string, owner: ContainerProjectOwner, name: string, actor: SwarmActor): Promise<void> {
    await this.ownedStacks.removeOwned(swarmId, owner, name, actor);
  }

  /** Null: there is no such stack (any more). */
  async findOwnedStack(swarmId: string, owner: ContainerProjectOwner, name: string): Promise<OwnedStackInfo | null> {
    const stack = await this.ownedStacks.findOwned(swarmId, owner, name);

    return stack ? await this.toInfo(swarmId, stack) : null;
  }

  /** Stacks of an add-on in several swarms by its reference, for lists. */
  async listOwnedStacks(swarmIds: readonly string[], ownerModule: string): Promise<Map<string, OwnedStackInfo>> {
    const ids = [...new Set(swarmIds)];
    const stacks = await this.stacks.listOwned(ids, ownerModule);
    const infos = new Map<string, OwnedStackInfo>();

    for (const swarm of stacks.length > 0 ? await this.swarms.listByIds(ids) : []) {
      const open = (await this.volumeQueries.list(swarm)).filter(({ question }) => question);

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
    const swarm = await this.swarmAccess.access(swarmId, actor);

    if (!(await this.volumeQueries.list(swarm)).some(({ id, reason }) => id === volumeId && reason !== 'deleting'))
      return;

    try {
      await this.volumeActions.deleteVolume(swarmId, volumeId, undefined, actor);
    } catch (error: unknown) {
      const answer = error instanceof ConflictException ? (error.getResponse() as Record<string, unknown>) : {};

      if (answer['code'] !== SWARM_VOLUME_DELETE_CODE) throw error;

      await this.volumeActions.deleteVolume(swarmId, volumeId, String(answer['confirm']), actor);
    }
  }

  /**
   * Removes a network that came with a stack (`decabill-swarm-*`). False: something still uses it. Fine when it is gone.
   */
  async removeNetwork(swarmId: string, network: string): Promise<boolean> {
    const result = await this.managers.onManager(swarmId, swarmNetworkRemoveScript(network));

    if (!result) throw notRunning('No manager of the swarm answers');

    if (result.code === SWARM_NETWORK_IN_USE_EXIT_CODE) return false;

    if (result.code !== 0) throw notRunning('Docker does not answer on the manager of the swarm');

    return true;
  }

  /** Services of every stack, or of one; null: no manager answers. */
  async findRuntime(swarmId: string, stack?: string): Promise<Map<string, SwarmServiceRuntime[]> | null> {
    const result = await this.managers.onManager(swarmId, swarmRuntimeScript(stack));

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
    const found = await this.managers.onManager(swarmId, swarmTaskContainerScript(`${stack}_${service}`));
    const [nodeId = '', containerId = ''] = (found?.stdout ?? '').trim().split(' ');

    if (!found) throw notRunning('No manager of the swarm answers');

    if (found.code !== 0 || !/^[0-9a-f]{64}$/.test(containerId)) {
      throw notRunning(`The service ${service} does not run`);
    }

    const node = (await this.nodes.listBySwarmIds([swarmId])).find((entry) => entry.dockerNodeId === nodeId);
    const server = node ? await this.servers.find(node.subscriptionId, node.itemId) : null;

    if (!server || server.missing.includes('suspended')) {
      throw notRunning(`The server of the service ${service} cannot be used`);
    }

    return await runOnServer(this.servers, server, `docker exec ${containerId} ${command.map(shellQuote).join(' ')}`, {
      timeoutMs: options.timeoutMs ?? EXEC_TIMEOUT_MS,
    });
  }

  private async toInfo(swarmId: string, stack: ContainerSwarmStackEntity): Promise<OwnedStackInfo> {
    const [swarm] = await this.swarms.listByIds([swarmId]);

    return infoOf(
      stack,
      swarm ? (await this.volumeQueries.list(swarm, stack.name)).filter(({ question }) => question) : [],
    );
  }

  private async describe(swarms: readonly ContainerSwarmEntity[]): Promise<SwarmInfo[]> {
    const nodes = await this.nodes.listBySwarmIds(swarms.map(({ id }) => id));
    const servers = await this.servers.mapByItemId(nodes);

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
