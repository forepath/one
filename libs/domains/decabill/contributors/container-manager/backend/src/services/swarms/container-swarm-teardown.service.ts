import { Injectable, Logger } from '@nestjs/common';

import { DRAIN_POLL_MS } from '../../constants/swarm-timing.constants';
import { ContainerSwarmNodesRepository } from '../../repositories/container-swarm-nodes.repository';
import { ContainerSwarmsRepository } from '../../repositories/container-swarms.repository';
import { message } from '../../utils/errors.utils';
import { runOnServer } from '../../utils/swarms/run-on-server.utils';
import { swarmNodeUpdateScript } from '../../utils/swarms/swarm-node-scripts.utils';

import { ContainerSwarmEventsService } from './container-swarm-events.service';
import { ContainerSwarmLeaseService } from './container-swarm-lease.service';
import { ContainerSwarmLeavingService } from './container-swarm-leaving.service';
import { ContainerSwarmManagersService } from './container-swarm-managers.service';
import { ContainerSwarmPortsService } from './container-swarm-ports.service';
import { ContainerSwarmScheduleService } from './container-swarm-schedule.service';
import { ContainerSwarmServersService } from './container-swarm-servers.service';

const TEARDOWN_TIMEOUT_MS = 4 * 60_000;

/** Takes a server out of its swarm because its service ends. */
@Injectable()
export class ContainerSwarmTeardownService {
  private readonly logger = new Logger(ContainerSwarmTeardownService.name);

  constructor(
    private readonly swarms: ContainerSwarmsRepository,
    private readonly nodes: ContainerSwarmNodesRepository,
    private readonly servers: ContainerSwarmServersService,
    private readonly events: ContainerSwarmEventsService,
    private readonly lease: ContainerSwarmLeaseService,
    private readonly managers: ContainerSwarmManagersService,
    private readonly ports: ContainerSwarmPortsService,
    private readonly leaving: ContainerSwarmLeavingService,
    private readonly schedule: ContainerSwarmScheduleService,
  ) {}

  /**
   * The service of a node ends and its server is deleted right after: the node is emptied and removed first. A worker
   * takes over when the last manager goes. Bounded in time; the row is gone afterwards in any case.
   */
  async leaveForTeardown(itemId: string): Promise<void> {
    const [node] = await this.nodes.listByItemIds([itemId]);

    if (!node) return;

    try {
      if (node.dockerNodeId) {
        await this.nodes.patch(node.id, { state: 'leaving', leavingSince: new Date() });
        await this.teardownNode(node.swarmId, node.id);
      }
    } catch (error: unknown) {
      this.logger.warn(`Node ${node.id} could not leave its swarm before its server ended: ${message(error)}`);
    }

    await this.nodes.delete(node.id);

    const swarm = await this.swarms.findById(node.swarmId);

    if (swarm) await this.ports.closePorts(swarm, await this.nodes.listBySwarmIds([swarm.id]));

    this.schedule.trigger(node.swarmId);
  }

  private async teardownNode(swarmId: string, nodeId: string): Promise<void> {
    const deadline = Date.now() + TEARDOWN_TIMEOUT_MS;
    let forced = false;

    while (Date.now() < deadline) {
      const outcome = await this.lease.withLease(swarmId, async () => {
        const swarm = await this.swarms.findById(swarmId);
        const nodes = await this.nodes.listBySwarmIds([swarmId]);
        const node = nodes.find((entry) => entry.id === nodeId);

        if (!swarm || !node) return 'removed' as const;

        const servers = await this.servers.mapByItemId(nodes);
        const server = await this.servers.find(node.subscriptionId, node.itemId, { ended: true });
        const others = nodes.filter((entry) => entry.id !== nodeId && entry.dockerNodeId);

        if (others.length === 0) {
          await this.leaving.leaveHost(swarmId, server);

          return 'removed' as const;
        }

        const found = await this.managers.findManager(nodes, servers, nodeId);

        if (!found) {
          // Only this node is a manager: a worker takes over.
          const own = await this.managers.findManager([node], new Map(server ? [[node.itemId, server]] : []));
          const heir = own?.observation.nodes.find((entry) => entry.dockerNodeId !== node.dockerNodeId && entry.ready);
          const heirNode = nodes.find((entry) => entry.dockerNodeId && entry.dockerNodeId === heir?.dockerNodeId);

          if (!own || !heir || !heirNode) return 'removed' as const;

          await runOnServer(
            this.servers,
            own.manager.server,
            swarmNodeUpdateScript(heir.dockerNodeId, { role: 'manager' }),
          );
          await this.nodes.patch(heirNode.id, { role: 'manager', actualRole: 'manager' });
          await this.events.happened(swarm, 'node.changed', { node: heir.hostname, role: 'manager' });

          return 'draining' as const;
        }

        return await this.leaving.removeNode(swarm, node, nodes, server, found.manager, found.observation);
      });

      if (outcome === 'removed') return;

      if (outcome === 'failed') {
        if (forced) return;

        // The server goes away in any case: at least the others shall not wait for it.
        forced = true;
        await this.nodes.patch(nodeId, { forceRemove: true });
        continue;
      }

      await new Promise((resolve) => setTimeout(resolve, DRAIN_POLL_MS));
    }
  }
}
