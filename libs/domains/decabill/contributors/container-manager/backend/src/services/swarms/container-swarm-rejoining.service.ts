import { Injectable } from '@nestjs/common';

import { SWARM_TAKEN_BACK_EXIT_CODE } from '../../constants/swarm-exit-codes.constants';
import { JOIN_TIMEOUT_MS, REJOIN_POLL_MS } from '../../constants/swarm-timing.constants';
import type { ContainerSwarmNodeEntity } from '../../entities/container-swarm-node.entity';
import type { ContainerSwarmEntity } from '../../entities/container-swarm.entity';
import type { SwarmObservation } from '../../types/swarm-state.types';
import type { Manager, NextRun, SwarmServer } from '../../types/swarms.types';
import { runOnServer } from '../../utils/swarms/run-on-server.utils';
import { isFormerManager } from '../../utils/swarms/swarm-managers.utils';
import { swarmFormerManagerScript, swarmNodeRemoveScript } from '../../utils/swarms/swarm-node-scripts.utils';
import { serverNameOf } from '../../utils/swarms/swarm-nodes.utils';

import { ContainerSwarmEventsService } from './container-swarm-events.service';
import { ContainerSwarmNodeStateService } from './container-swarm-node-state.service';
import { ContainerSwarmServersService } from './container-swarm-servers.service';

const MAX_REJOIN_POLLS = 180;
/** Looks a former manager that answers gets to come back by itself; Docker takes about 15 seconds. */
const REJOIN_GRACE_POLLS = 3;

/** Brings managers from before a recovery back into the swarm. */
@Injectable()
export class ContainerSwarmRejoiningService {
  /** By swarm: looks for former managers after it was recovered. */
  private readonly rejoinPolls = new Map<string, number>();
  /** By node: looks at which a former manager answered. */
  private readonly rejoinAnswers = new Map<string, number>();

  constructor(
    private readonly servers: ContainerSwarmServersService,
    private readonly events: ContainerSwarmEventsService,
    private readonly nodeState: ContainerSwarmNodeStateService,
  ) {}

  /**
   * Managers from before the swarm was recovered. Docker makes them give up what they knew once they reach the swarm.
   * One that has not after a while (two of three may even go on as a swarm of their own) leaves and joins again.
   */
  async bringBack(
    swarm: ContainerSwarmEntity,
    nodes: ContainerSwarmNodeEntity[],
    servers: Map<string, SwarmServer>,
    manager: Manager,
    observation: SwarmObservation,
  ): Promise<NextRun> {
    const former = nodes.filter((node) => isFormerManager(node) && node.state !== 'leaving');

    await Promise.all(
      former.map(async (node) => {
        const server = servers.get(node.itemId) ?? null;

        if (!node.dockerNodeId || !server || server.missing.includes('suspended')) return;

        const answers = this.rejoinAnswers.get(node.id) ?? 0;
        const leave = answers >= REJOIN_GRACE_POLLS;
        const result = await runOnServer(
          this.servers,
          server,
          swarmFormerManagerScript(swarm.id, manager.node.dockerNodeId as string, leave),
          { timeoutMs: JOIN_TIMEOUT_MS },
        );
        const seen = observation.nodes.find((entry) => entry.dockerNodeId === node.dockerNodeId);

        if (result.code === SWARM_TAKEN_BACK_EXIT_CODE && seen?.ready) {
          await this.nodeState.change(node, {
            state: 'ready',
            reason: null,
            error: null,
            actualRole: seen.voter ? 'manager' : 'worker',
          });
        }

        if (result.code !== 0) return;

        if (!leave) {
          this.rejoinAnswers.set(node.id, answers + 1);

          return;
        }

        // Removed only after it left: refused by the swarm, it would never notice that it is no manager any more.
        if ((await runOnServer(this.servers, manager.server, swarmNodeRemoveScript(node.dockerNodeId))).code !== 0)
          return;

        await this.nodeState.change(node, {
          dockerNodeId: null,
          actualRole: null,
          leader: false,
          taskCount: 0,
          state: 'waiting',
          reason: null,
          error: null,
        });
        this.servers.isBack(node.itemId);
        await this.events.happened(swarm, 'node.rejoins', { node: seen?.hostname || serverNameOf(server) });
      }),
    );

    for (const node of nodes) if (!isFormerManager(node)) this.rejoinAnswers.delete(node.id);

    if (former.every((node) => !isFormerManager(node))) {
      this.rejoinPolls.delete(swarm.id);

      return null;
    }

    const polls = (this.rejoinPolls.get(swarm.id) ?? 0) + 1;

    this.rejoinPolls.set(swarm.id, polls);

    return polls <= MAX_REJOIN_POLLS ? REJOIN_POLL_MS : null;
  }

  /** The swarm is gone. */
  forget(swarmId: string): void {
    this.rejoinPolls.delete(swarmId);
  }
}
