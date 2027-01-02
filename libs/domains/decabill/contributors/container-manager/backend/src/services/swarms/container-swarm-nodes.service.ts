import type { SwarmActor } from '@decabill/container-manager-api';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import {
  MAX_SWARM_NODES,
  SWARM_FORMER_MANAGER_CODE,
  SWARM_IN_USE_CODE,
  SWARM_LAST_MANAGER_CODE,
  SWARM_MAJORITY_CODE,
  SWARM_MANAGER_DOWN_CODE,
} from '../../constants/container-swarm.constants';
import type { SwarmDetailDto, SwarmNodeAssignDto, SwarmNodeUpdateDto } from '../../dto/container-swarm.dto';
import type { ContainerSwarmNodeEntity } from '../../entities/container-swarm-node.entity';
import type { ContainerSwarmEntity } from '../../entities/container-swarm.entity';
import { ContainerSwarmNodesRepository } from '../../repositories/container-swarm-nodes.repository';
import type { SwarmLeaveOptions, SwarmServer } from '../../types/swarms.types';
import { isFormerManager, keepsMajority } from '../../utils/swarms/swarm-managers.utils';
import { limitReached, serviceTaken } from '../../utils/swarms/swarm-requests.utils';
import { ContainerSwarmVolumeEffectsService } from '../volumes/container-swarm-volume-effects.service';

import { ContainerSwarmAccessService } from './container-swarm-access.service';
import { ContainerSwarmEventsService } from './container-swarm-events.service';
import { ContainerSwarmQueriesService } from './container-swarm-queries.service';
import { ContainerSwarmScheduleService } from './container-swarm-schedule.service';
import { ContainerSwarmServersService } from './container-swarm-servers.service';

const POSTGRES_UNIQUE_VIOLATION = '23505';

/** Servers of a swarm as people assign them. */
@Injectable()
export class ContainerSwarmNodesService {
  constructor(
    private readonly nodes: ContainerSwarmNodesRepository,
    private readonly servers: ContainerSwarmServersService,
    private readonly events: ContainerSwarmEventsService,
    private readonly schedule: ContainerSwarmScheduleService,
    private readonly swarmAccess: ContainerSwarmAccessService,
    private readonly queries: ContainerSwarmQueriesService,
    private readonly volumeEffects: ContainerSwarmVolumeEffectsService,
  ) {}

  async addNodes(id: string, nodes: SwarmNodeAssignDto[], actor: SwarmActor): Promise<SwarmDetailDto> {
    const swarm = await this.swarmAccess.changeable(id, actor);
    const existing = await this.nodes.listBySwarmIds([id]);

    if (existing.length + nodes.length > MAX_SWARM_NODES) {
      throw limitReached(`At most ${MAX_SWARM_NODES} servers are allowed per swarm`);
    }

    await this.assertAssignable(swarm.userId, nodes);

    for (const node of await this.assign(swarm, nodes)) {
      await this.events.requested(swarm, actor, 'node', 'join', node.id, { role: node.role });
    }

    this.schedule.trigger(id);

    return await this.queries.get(id, actor);
  }

  async updateNode(id: string, nodeId: string, dto: SwarmNodeUpdateDto, actor: SwarmActor): Promise<SwarmDetailDto> {
    const swarm = await this.swarmAccess.changeable(id, actor);
    const node = await this.node(id, nodeId);

    if (node.state === 'leaving') throw new ConflictException('The server is leaving the swarm');

    if (dto.role === 'worker' && node.role === 'manager') {
      await this.assertOtherManager(swarm, node);
      await this.assertMajority(swarm, node, true);
    }

    const affected = [
      ...(dto.availability === 'drain' && node.availability !== 'drain'
        ? await this.volumeEffects.affected(swarm, [node])
        : []),
      ...(dto.role && dto.role !== node.role ? await this.volumeEffects.affectedByRole(swarm, node, dto.role) : []),
    ];

    this.volumeEffects.assertConfirmed([...new Map(affected.map((row) => [row.id, row])).values()], dto.confirm, [
      'update',
      id,
      nodeId,
      dto.role ?? null,
      dto.availability ?? null,
    ]);

    const patch = {
      ...(dto.role ? { role: dto.role } : {}),
      ...(dto.availability ? { availability: dto.availability } : {}),
    };

    if (Object.keys(patch).length > 0) {
      // A recovery may have started during the checks.
      await this.swarmAccess.changeable(id, actor);
      await this.nodes.patch(nodeId, patch);
      await this.events.requested(swarm, actor, 'node', 'update', nodeId, patch);
      this.schedule.trigger(id);
    }

    return await this.queries.get(id, actor);
  }

  /** The server leaves after it was emptied. `force`: it does not answer any more and is only taken off the list. */
  async removeNode(
    id: string,
    nodeId: string,
    { force = false, confirm, formerManager = false }: SwarmLeaveOptions,
    actor: SwarmActor,
  ): Promise<SwarmDetailDto> {
    const swarm = await this.swarmAccess.changeable(id, actor);
    const node = await this.node(id, nodeId);

    // Nothing is left to go on with once the service ended.
    if (
      force &&
      !formerManager &&
      isFormerManager(node) &&
      (await this.servers.find(node.subscriptionId, node.itemId))
    ) {
      throw new ConflictException({
        message:
          'This manager is from before a recovery of the swarm. Removed now, it could go on as a second swarm with the same services when it comes back, and Decabill could not stop that. It joins again on its own once it answers. Confirm with formerManager only if it was deleted or installed anew',
        code: SWARM_FORMER_MANAGER_CODE,
      });
    }

    if (swarm.clusterId && node.dockerNodeId) {
      const joined = (await this.nodes.listBySwarmIds([id])).filter((entry) => entry.dockerNodeId);

      if (joined.length === 1) {
        throw new ConflictException({
          message: 'This is the only server of the swarm: dissolve the swarm instead',
          code: SWARM_IN_USE_CODE,
        });
      }

      if ((node.actualRole ?? node.role) === 'manager') {
        await this.assertOtherManager(swarm, node);

        if (node.state !== 'leaving') await this.assertMajority(swarm, node, !force);
      }
    }

    if (node.state !== 'leaving') {
      this.volumeEffects.assertConfirmed(await this.volumeEffects.affected(swarm, [node]), confirm, [
        'remove',
        id,
        nodeId,
        force,
      ]);
    }

    if (!swarm.clusterId && swarm.state === 'planned' && !node.address) {
      await this.nodes.delete(nodeId);
    } else {
      // A recovery may have started during the checks.
      await this.swarmAccess.changeable(id, actor);
      await this.nodes.patch(nodeId, {
        state: 'leaving',
        forceRemove: force || node.forceRemove,
        leavingSince: node.leavingSince ?? new Date(),
        // It still must not speak for the swarm.
        ...(isFormerManager(node) ? {} : { reason: null }),
        error: null,
      });
    }

    await this.events.requested(swarm, actor, 'node', 'leave', nodeId, { force });
    this.schedule.trigger(id);

    return await this.queries.get(id, actor);
  }

  /** Planned nodes of a service whose Containers add-on goes away. */
  async forgetService(itemId: string): Promise<void> {
    for (const node of await this.nodes.listByItemIds([itemId])) await this.nodes.delete(node.id);
  }

  /** Own servers that are in no swarm yet. */
  async assertAssignable(userId: string, nodes: readonly SwarmNodeAssignDto[]): Promise<void> {
    if (new Set(nodes.map((node) => node.itemId)).size !== nodes.length) {
      throw new BadRequestException('A server is listed twice');
    }

    const servers: Map<string, SwarmServer> = await this.servers.mapByItemId(nodes);

    if (nodes.some((node) => servers.get(node.itemId)?.subscription.userId !== userId)) {
      throw new NotFoundException('Server not found');
    }

    if ((await this.nodes.listByItemIds(nodes.map((node) => node.itemId))).length > 0) throw serviceTaken();
  }

  async assign(swarm: ContainerSwarmEntity, nodes: readonly SwarmNodeAssignDto[]): Promise<ContainerSwarmNodeEntity[]> {
    const created: ContainerSwarmNodeEntity[] = [];

    try {
      for (const { subscriptionId, itemId, role } of nodes) {
        created.push(await this.nodes.create({ swarmId: swarm.id, subscriptionId, itemId, role }));
      }
    } catch (error: unknown) {
      for (const node of created) await this.nodes.delete(node.id);

      // Assigned to another swarm at the same moment.
      throw (error as { code?: string })?.code === POSTGRES_UNIQUE_VIOLATION ? serviceTaken() : error;
    }

    return created;
  }

  private async node(swarmId: string, nodeId: string): Promise<ContainerSwarmNodeEntity> {
    const node = await this.nodes.findByIdAndSwarmId(nodeId, swarmId);

    if (!node) throw new NotFoundException('Server not found in this swarm');

    return node;
  }

  /** While other servers stay, one of them has to be a manager that is really in the swarm. */
  private async assertOtherManager(swarm: ContainerSwarmEntity, node: ContainerSwarmNodeEntity): Promise<void> {
    const others = (await this.nodes.listBySwarmIds([swarm.id])).filter(
      (entry) => entry.id !== node.id && entry.state !== 'leaving',
    );
    const enough = others.some(
      (entry) =>
        entry.role === 'manager' &&
        (!swarm.clusterId || (!!entry.dockerNodeId && entry.actualRole === 'manager' && entry.state === 'ready')),
    );

    if (!enough) {
      throw new ConflictException({
        message: 'This is the last manager: make another server a manager first',
        code: SWARM_LAST_MANAGER_CODE,
      });
    }
  }

  /**
   * The managers that stay have to be able to decide without this one. A manager that is being demoted or taken out
   * counts until Docker has taken its vote, but is not relied on. `answers`: it has to take part itself.
   */
  private async assertMajority(
    swarm: ContainerSwarmEntity,
    node: ContainerSwarmNodeEntity,
    answers: boolean,
  ): Promise<void> {
    if (!swarm.clusterId || !node.dockerNodeId || node.actualRole !== 'manager') return;

    if (answers && node.state !== 'ready') {
      throw new ConflictException({
        message:
          'This manager does not answer: wait until it is back. Take it out without an answer only if it never comes back',
        code: SWARM_MANAGER_DOWN_CODE,
      });
    }

    const managers = (await this.nodes.listBySwarmIds([swarm.id]))
      .filter((entry) => entry.dockerNodeId && entry.actualRole === 'manager' && !isFormerManager(entry))
      .map(({ id, role, state }) => ({ id, certain: role === 'manager' && state === 'ready' }));

    if (!keepsMajority(managers, node.id)) {
      throw new ConflictException({
        message:
          'Without this manager, the others would have no majority: wait until all managers answer and changes of roles are done',
        code: SWARM_MAJORITY_CODE,
      });
    }
  }
}
