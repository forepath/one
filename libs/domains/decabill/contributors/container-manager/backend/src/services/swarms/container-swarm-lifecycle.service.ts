import type { SwarmActor } from '@decabill/container-manager-api';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import { MAX_SWARMS_PER_CUSTOMER, SWARM_PORTS } from '../../constants/container-swarm.constants';
import type {
  SwarmCreateDto,
  SwarmDetailDto,
  SwarmRecoveryDto,
  SwarmRecoveryRequestDto,
  SwarmUpdateDto,
} from '../../dto/container-swarm.dto';
import { ContainerSwarmNodesRepository } from '../../repositories/container-swarm-nodes.repository';
import { ContainerSwarmStacksRepository } from '../../repositories/container-swarm-stacks.repository';
import { ContainerSwarmsRepository } from '../../repositories/container-swarms.repository';
import type { SwarmLeaveOptions } from '../../types/swarms.types';
import { checkedName, limitReached, recovering, requireUser } from '../../utils/swarms/swarm-requests.utils';
import { ContainerSwarmVolumeEffectsService } from '../volumes/container-swarm-volume-effects.service';

import { ContainerSwarmAccessService } from './container-swarm-access.service';
import { ContainerSwarmEventsService } from './container-swarm-events.service';
import { ContainerSwarmLeaseService } from './container-swarm-lease.service';
import { ContainerSwarmNetworksService } from './container-swarm-networks.service';
import { ContainerSwarmNodesService } from './container-swarm-nodes.service';
import { ContainerSwarmQueriesService } from './container-swarm-queries.service';
import { ContainerSwarmRecoveryService } from './container-swarm-recovery.service';
import { ContainerSwarmScheduleService } from './container-swarm-schedule.service';

/** Seconds a request to recover a swarm waits for the pass that runs: it may be waiting for servers that are off. */
const RECOVERY_WAIT_S = 40;

/** Creates, changes, recovers and dissolves swarms. */
@Injectable()
export class ContainerSwarmLifecycleService {
  constructor(
    private readonly swarms: ContainerSwarmsRepository,
    private readonly nodes: ContainerSwarmNodesRepository,
    private readonly stacks: ContainerSwarmStacksRepository,
    private readonly networks: ContainerSwarmNetworksService,
    private readonly events: ContainerSwarmEventsService,
    private readonly schedule: ContainerSwarmScheduleService,
    private readonly lease: ContainerSwarmLeaseService,
    private readonly recovery: ContainerSwarmRecoveryService,
    private readonly swarmAccess: ContainerSwarmAccessService,
    private readonly queries: ContainerSwarmQueriesService,
    private readonly swarmNodes: ContainerSwarmNodesService,
    private readonly volumeEffects: ContainerSwarmVolumeEffectsService,
  ) {}

  async create(dto: SwarmCreateDto, actor: SwarmActor): Promise<SwarmDetailDto> {
    const userId = requireUser(actor);
    const name = checkedName(dto.name);
    const [network] = await this.networks.listNetworksByIds([dto.networkId]);

    if (!network || network.userId !== userId) throw new NotFoundException('Network not found');

    if ((await this.swarms.listByUserId(userId)).length >= MAX_SWARMS_PER_CUSTOMER) {
      throw limitReached(`At most ${MAX_SWARMS_PER_CUSTOMER} swarms are allowed`);
    }

    await this.assertFreeName(userId, name);

    const nodes = dto.nodes ?? [];

    await this.swarmNodes.assertAssignable(userId, nodes);

    if (nodes.length > 0 && !nodes.some((node) => node.role === 'manager')) {
      throw new BadRequestException('A swarm needs at least one manager');
    }

    const swarm = await this.swarms.create({
      userId,
      name,
      description: dto.description?.trim() ?? '',
      networkId: network.id,
    });

    try {
      await this.swarmNodes.assign(swarm, nodes);
    } catch (error: unknown) {
      await this.swarms.delete(swarm.id);
      throw error;
    }

    // Keeps the network while the swarm is planned; ports open when it starts.
    await this.networks.saveUse({
      networkId: network.id,
      ref: swarm.id,
      label: `Swarm ${name}`,
      memberIds: [],
      ports: SWARM_PORTS.map((port) => ({ ...port })),
    });
    await this.events.requested(swarm, actor, 'swarm', 'create', swarm.id, { name, nodes: nodes.length });
    this.schedule.trigger(swarm.id);

    return await this.queries.get(swarm.id, actor);
  }

  async update(id: string, dto: SwarmUpdateDto, actor: SwarmActor): Promise<SwarmDetailDto> {
    const swarm = await this.swarmAccess.changeable(id, actor);
    const name = dto.name === undefined ? swarm.name : checkedName(dto.name);

    if (name !== swarm.name) await this.assertFreeName(swarm.userId, name);

    await this.swarms.patch(id, {
      name,
      ...(dto.description === undefined ? {} : { description: dto.description.trim() }),
    });
    await this.events.requested(swarm, actor, 'swarm', 'update', id, { name });
    this.schedule.trigger(id);

    return await this.queries.get(id, actor);
  }

  /**
   * Every server leaves; stacks and their containers are gone afterwards. `force`: does not wait for dead servers.
   * `confirm`: services with local data stop, their data stays on the servers.
   */
  async dissolve(id: string, { force = false, confirm }: SwarmLeaveOptions, actor: SwarmActor): Promise<void> {
    const swarm = await this.swarmAccess.access(id, actor);

    if (!swarm.clusterId && swarm.state === 'planned' && !(await this.hasTouchedServers(id))) {
      await this.networks.removeUse(id);
      await this.swarms.delete(id);
      await this.events.dissolved(swarm, actor);

      return;
    }

    if (swarm.state !== 'dissolving') {
      this.volumeEffects.assertConfirmed(await this.volumeEffects.affected(swarm), confirm, ['dissolve', id, force]);
    }

    await this.swarms.patch(id, { state: 'dissolving', dissolveForce: force || swarm.dissolveForce });
    await this.events.requested(swarm, actor, 'swarm', 'dissolve', id, { force });
    this.schedule.trigger(id, 0);
  }

  /** Looks again now: failed joins and stacks are tried anew. */
  async retry(id: string, actor: SwarmActor): Promise<SwarmDetailDto> {
    await this.swarmAccess.access(id, actor);

    for (const stack of await this.stacks.listBySwarmId(id)) {
      if (stack.state === 'failed') await this.stacks.requeue(stack);
    }

    this.schedule.trigger(id, 0);

    return await this.queries.get(id, actor);
  }

  /** Whether the swarm can start again with one of its managers, as the servers say now. */
  async recoveryOptions(id: string, actor: SwarmActor): Promise<SwarmRecoveryDto> {
    return await this.recovery.options(await this.swarmAccess.access(id, actor));
  }

  /**
   * The swarm lost the majority of its managers for good: one that is left starts it again on its own. While the chosen
   * one does not answer any more, another can be chosen.
   */
  async recover(id: string, dto: SwarmRecoveryRequestDto, actor: SwarmActor): Promise<SwarmDetailDto> {
    const before = await this.swarmAccess.recoverable(id, actor);
    const looks = await this.recovery.check(before, dto);
    const begun = await this.lease.exclusively(
      id,
      async () => {
        const swarm = await this.swarmAccess.recoverable(id, actor);
        const nodes = await this.nodes.listBySwarmIds([id]);
        const chosen = nodes.find(({ reason }) => reason === 'recovering')?.id;

        // Somebody else was faster while the servers were asked.
        if (
          swarm.state === 'recovering' &&
          chosen !== looks.find(({ node }) => node.reason === 'recovering')?.node.id
        ) {
          throw recovering();
        }

        await this.recovery.begin(swarm, dto.nodeId, looks, nodes, actor);

        return true;
      },
      RECOVERY_WAIT_S,
    );

    if (!begun) throw new ConflictException('The swarm is being checked right now: try again in a moment');

    this.schedule.trigger(id, 0);

    return await this.queries.get(id, actor);
  }

  private async hasTouchedServers(swarmId: string): Promise<boolean> {
    return (await this.nodes.listBySwarmIds([swarmId])).some((node) => !!node.address);
  }

  private async assertFreeName(userId: string, name: string): Promise<void> {
    if (await this.swarms.findByUserIdAndName(userId, name)) {
      throw new ConflictException('A swarm with this name exists already');
    }
  }
}
