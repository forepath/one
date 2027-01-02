import { Injectable } from '@nestjs/common';

import type { SwarmNodeReason } from '../../constants/container-swarm.constants';
import { JOIN_TIMEOUT_MS, SWARM_NOTICES_OF_NODE } from '../../constants/swarm-timing.constants';
import type { ContainerSwarmNodeEntity } from '../../entities/container-swarm-node.entity';
import type { ContainerSwarmEntity } from '../../entities/container-swarm.entity';
import { ContainerSwarmNodesRepository } from '../../repositories/container-swarm-nodes.repository';
import { ContainerSwarmsRepository } from '../../repositories/container-swarms.repository';
import type { SwarmObservation } from '../../types/swarm-state.types';
import type { Manager, NextRun, SwarmServer } from '../../types/swarms.types';
import { runOnServer } from '../../utils/swarms/run-on-server.utils';
import { demotionProblem, isFormerManager } from '../../utils/swarms/swarm-managers.utils';
import { swarmNodeRemoveScript, swarmNodeUpdateScript } from '../../utils/swarms/swarm-node-scripts.utils';
import { dockerReasonOf, serverNameOf } from '../../utils/swarms/swarm-nodes.utils';
import { swarmLeaveScript } from '../../utils/swarms/swarm-setup-scripts.utils';
import { ContainerSwarmVolumesService } from '../volumes/container-swarm-volumes.service';

import { ContainerSwarmEventsService } from './container-swarm-events.service';
import { ContainerSwarmNetworksService } from './container-swarm-networks.service';
import { ContainerSwarmNodeStateService } from './container-swarm-node-state.service';
import { ContainerSwarmPortsService } from './container-swarm-ports.service';
import { ContainerSwarmRolesService } from './container-swarm-roles.service';
import { ContainerSwarmServersService } from './container-swarm-servers.service';

const DRAIN_TIMEOUT_MS = 120_000;

/** Takes servers out of a swarm and dissolves swarms. */
@Injectable()
export class ContainerSwarmLeavingService {
  constructor(
    private readonly swarms: ContainerSwarmsRepository,
    private readonly nodes: ContainerSwarmNodesRepository,
    private readonly servers: ContainerSwarmServersService,
    private readonly networks: ContainerSwarmNetworksService,
    private readonly events: ContainerSwarmEventsService,
    private readonly volumeSync: ContainerSwarmVolumesService,
    private readonly nodeState: ContainerSwarmNodeStateService,
    private readonly ports: ContainerSwarmPortsService,
    private readonly roles: ContainerSwarmRolesService,
  ) {}

  /** Nodes that shall leave but never got into the swarm (at most a join was interrupted). */
  async dropUnjoined(
    swarm: ContainerSwarmEntity,
    nodes: ContainerSwarmNodeEntity[],
    servers: Map<string, SwarmServer>,
  ): Promise<void> {
    for (const node of nodes.filter((entry) => entry.state === 'leaving' && !entry.dockerNodeId)) {
      if (node.address) await this.leaveHost(swarm.id, servers.get(node.itemId) ?? null);

      await this.nodes.delete(node.id);
      this.nodeState.resolveFor([node], ...SWARM_NOTICES_OF_NODE);
    }
  }

  async removeNode(
    swarm: ContainerSwarmEntity,
    node: ContainerSwarmNodeEntity,
    nodes: ContainerSwarmNodeEntity[],
    server: SwarmServer | null,
    manager: Manager,
    observation: SwarmObservation,
  ): Promise<'draining' | 'removed' | 'failed'> {
    const seen = observation.nodes.find((entry) => entry.dockerNodeId === node.dockerNodeId);
    // A manager from before a recovery stays marked as one: it must not speak for the swarm while it is leaving.
    const former = isFormerManager(node);
    const failed: SwarmNodeReason | null = former ? node.reason : 'leave_failed';

    if (seen) {
      const managers = observation.nodes.filter((entry) => entry.voter);

      if (seen.voter && managers.length === 1) {
        await this.nodeState.change(node, { reason: failed, error: 'The last manager cannot leave' });

        return 'failed';
      }

      if (manager.node.id === node.id) {
        await this.nodeState.change(node, { reason: failed, error: 'No other manager answers' });

        return 'failed';
      }

      if (seen.availability !== 'drain') {
        await runOnServer(
          this.servers,
          manager.server,
          swarmNodeUpdateScript(seen.dockerNodeId, { availability: 'drain' }),
        );

        if (!node.forceRemove && seen.tasks > 0) return 'draining';
      }

      const since = node.leavingSince?.getTime() ?? 0;

      if (!node.forceRemove && seen.ready && seen.tasks > 0 && Date.now() - since < DRAIN_TIMEOUT_MS) return 'draining';

      // Demoted while it still answers, so the managers keep their majority.
      if (seen.ready && (seen.role === 'manager' || seen.voter || node.actualRole === 'manager')) {
        const started = seen.role === 'worker';
        const problem = started ? null : demotionProblem(node, nodes, manager, observation);

        if (problem) {
          await this.nodeState.change(node, { reason: failed, error: problem });

          return 'failed';
        }

        const outcome = await this.roles.demote(manager, server, seen.dockerNodeId, started);

        // Forced: it is shut out of the swarm below, whatever it believes to be.
        if (outcome !== 'done' && !node.forceRemove) {
          await this.nodeState.change(
            node,
            outcome === 'pending'
              ? { reason: former ? node.reason : null, error: null }
              : { reason: failed, error: 'The server could not be reached' },
          );

          return outcome === 'pending' ? 'draining' : 'failed';
        }

        if (outcome === 'done') await this.nodeState.change(node, { actualRole: 'worker', leader: false });
      }
    }

    const left = await this.leaveHost(swarm.id, server);

    if (!left && !node.forceRemove && server) {
      await this.nodeState.change(node, { reason: failed, error: 'The server could not be reached' });

      return 'failed';
    }

    if (seen) {
      const result = await runOnServer(this.servers, manager.server, swarmNodeRemoveScript(seen.dockerNodeId));

      if (result.code !== 0) {
        await this.nodeState.change(node, { reason: failed, error: dockerReasonOf(result) });

        return 'failed';
      }
    }

    await this.nodes.delete(node.id);
    await this.swarms.patch(swarm.id, { rotateTokens: true });
    this.volumeSync.forgetNode(node);
    this.nodeState.resolveFor([node], ...SWARM_NOTICES_OF_NODE);
    await this.ports.closePorts(
      swarm,
      nodes.filter((entry) => entry.id !== node.id),
    );
    await this.events.happened(swarm, 'node.left', { node: seen?.hostname ?? serverNameOf(server) });

    return 'removed';
  }

  async leaveHost(swarmId: string, server: SwarmServer | null): Promise<boolean> {
    if (!server) return false;

    return (
      (await runOnServer(this.servers, server, swarmLeaveScript(swarmId), { timeoutMs: JOIN_TIMEOUT_MS })).code === 0
    );
  }

  /** Every node leaves; the swarm row goes last. */
  async dissolve(swarm: ContainerSwarmEntity, nodes: ContainerSwarmNodeEntity[]): Promise<NextRun> {
    const servers = await this.servers.mapByItemId(nodes);
    let remaining = 0;

    for (const node of [...nodes].sort((a, b) => Number(a.role === 'manager') - Number(b.role === 'manager'))) {
      const server = servers.get(node.itemId) ?? null;

      if (node.address && server && !(await this.leaveHost(swarm.id, server)) && !swarm.dissolveForce) {
        await this.nodes.patch(node.id, { reason: 'leave_failed', error: 'The server could not be reached' });
        remaining += 1;
        continue;
      }

      await this.nodes.delete(node.id);
      this.volumeSync.forgetNode(node);
      this.nodeState.resolveFor([node], ...SWARM_NOTICES_OF_NODE);
    }

    if (remaining > 0) return null;

    await this.networks.removeUse(swarm.id);
    await this.swarms.delete(swarm.id);
    await this.events.dissolved(swarm);

    return null;
  }
}
