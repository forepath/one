import { Injectable } from '@nestjs/common';

import { SWARM_NOTICE_NODE, type SwarmNodeReason } from '../../constants/container-swarm.constants';
import { SETTLE_MS } from '../../constants/swarm-timing.constants';
import type { ContainerSwarmNodeEntity } from '../../entities/container-swarm-node.entity';
import type { ContainerSwarmEntity } from '../../entities/container-swarm.entity';
import type { SwarmObservation } from '../../types/swarm-state.types';
import type { SwarmServer } from '../../types/swarms.types';
import { isFormerManager } from '../../utils/swarms/swarm-managers.utils';
import { noticeTargetOf } from '../../utils/swarms/swarm-nodes.utils';

import { ContainerSwarmEventsService } from './container-swarm-events.service';
import { ContainerSwarmNodeStateService } from './container-swarm-node-state.service';
import { ContainerSwarmRecoveryService } from './container-swarm-recovery.service';
import { ContainerSwarmServersService } from './container-swarm-servers.service';

/** Writes down what the servers of a swarm report. */
@Injectable()
export class ContainerSwarmNodeSyncService {
  /** Swarms that can be managed again, and until when Docker may still take running servers for down. */
  private readonly settling = new Map<string, number>();

  constructor(
    private readonly servers: ContainerSwarmServersService,
    private readonly events: ContainerSwarmEventsService,
    private readonly recovery: ContainerSwarmRecoveryService,
    private readonly nodeState: ContainerSwarmNodeStateService,
  ) {}

  /** Writes what the manager reports; the in-memory nodes follow. True: a server has to be looked at again soon. */
  async syncNodes(
    swarm: ContainerSwarmEntity,
    nodes: ContainerSwarmNodeEntity[],
    servers: Map<string, SwarmServer>,
    observation: SwarmObservation,
  ): Promise<boolean> {
    const settling = Date.now() < (this.settling.get(swarm.id) ?? 0);
    let unsure = false;
    const observed = new Map(observation.nodes.map((node) => [node.dockerNodeId, node]));

    for (const node of nodes) {
      if (!node.dockerNodeId) continue;

      const seen = observed.get(node.dockerNodeId);

      // Former managers of a recovered swarm count again once Docker has given them a vote.
      if (seen && isFormerManager(node) && !(seen.ready && seen.voter)) continue;

      if (!seen) {
        // Removed by somebody on the server: joined again (a leaving node is finished by removeNode).
        if (node.state !== 'leaving') {
          await this.nodeState.change(node, {
            dockerNodeId: null,
            actualRole: null,
            leader: false,
            taskCount: 0,
            state: 'waiting',
            reason: null,
          });
        }

        continue;
      }

      const state = node.state === 'leaving' ? 'leaving' : seen.ready ? 'ready' : 'unreachable';
      const reason: SwarmNodeReason | null = seen.ready
        ? node.reason === 'change_failed'
          ? node.reason
          : null
        : servers.get(node.itemId)?.missing.includes('suspended')
          ? 'suspended'
          : 'node_down';

      // It answered during the whole outage: no alarm before it had the time to reach the new leader.
      if (settling && state === 'unreachable' && node.state === 'ready') {
        unsure = true;
        continue;
      }

      if (state === 'unreachable' && node.state === 'ready') {
        await this.events.happened(swarm, 'node.unreachable', { node: seen.hostname }, 'The node does not answer');
        this.nodeState.notifyNode(swarm, node, seen.hostname);
      } else if (state === 'ready' && node.state === 'unreachable') {
        this.servers.isBack(node.itemId);
        await this.events.happened(swarm, 'node.ready', { node: seen.hostname });
        this.events.resolve(noticeTargetOf(node), SWARM_NOTICE_NODE);
      }

      await this.nodeState.change(node, {
        // A manager until it is certain that it has stopped being one, and not before it has a vote.
        actualRole: seen.voter || node.actualRole === 'manager' ? 'manager' : 'worker',
        leader: seen.leader,
        taskCount: seen.tasks,
        ...(JSON.stringify(node.facts) === JSON.stringify(seen.facts) ? {} : { facts: seen.facts }),
        ...(state === 'leaving' ? {} : { state, reason, ...(reason ? {} : { error: null }) }),
      });
    }

    return unsure;
  }

  /** Writes what the servers say while no manager can speak for them. True: managers answer, but have no majority. */
  async recordHosts(
    swarm: ContainerSwarmEntity,
    nodes: ContainerSwarmNodeEntity[],
    servers: Map<string, SwarmServer>,
  ): Promise<boolean> {
    let lost = false;

    for (const { node, status } of await this.recovery.look(swarm, nodes, servers)) {
      if (node.state === 'leaving') {
        lost ||= !!status?.own && status.isManager;
      } else if (isFormerManager(node)) {
        // Whatever it says: it does not count before the recovered swarm has taken it back.
        lost ||= !!status?.own && status.isManager;
        await this.nodeState.change(node, { state: 'unreachable', leader: false });
      } else if (!status) {
        await this.nodeState.change(node, { state: 'unreachable', reason: 'server_unreachable', leader: false });
      } else if (status.own && status.isManager) {
        lost = true;
        await this.nodeState.change(node, {
          state: 'ready',
          reason: 'no_majority',
          error: null,
          actualRole: 'manager',
          leader: false,
        });
      } else if (status.own) {
        await this.nodeState.change(node, { state: 'ready', reason: null, error: null, leader: false });
      }
    }

    return lost;
  }

  /** The swarm is gone. */
  forget(swarmId: string): void {
    this.settling.delete(swarmId);
  }

  /** The swarm can be managed again, so Docker may still take running servers for down. */
  startSettling(swarmId: string): void {
    this.settling.set(swarmId, Date.now() + SETTLE_MS);
  }
}
