import type { NodeExecResult } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { UNREACHABLE_EXIT_CODE } from '../../constants/swarm-exit-codes.constants';
import { SWARM_STATE_SCRIPT } from '../../constants/swarm-scripts.constants';
import type { ContainerSwarmNodeEntity } from '../../entities/container-swarm-node.entity';
import { ContainerSwarmNodesRepository } from '../../repositories/container-swarm-nodes.repository';
import type { SwarmObservation } from '../../types/swarm-state.types';
import type { Manager, SwarmServer } from '../../types/swarms.types';
import { runOnServer } from '../../utils/swarms/run-on-server.utils';
import { managersOf } from '../../utils/swarms/swarm-managers.utils';
import { parseSwarmState } from '../../utils/swarms/swarm-state.utils';

import { ContainerSwarmServersService } from './container-swarm-servers.service';

/** Finds a manager that answers. */
@Injectable()
export class ContainerSwarmManagersService {
  constructor(
    private readonly nodes: ContainerSwarmNodesRepository,
    private readonly servers: ContainerSwarmServersService,
  ) {}

  /** A manager that answers with a majority behind it; one that stays is preferred. */
  async findManager(
    nodes: ContainerSwarmNodeEntity[],
    servers: Map<string, SwarmServer>,
    except?: string,
  ): Promise<{ manager: Manager; observation: SwarmObservation } | null> {
    for (const { node, server } of managersOf(nodes, servers)) {
      if (node.id === except) continue;

      const result = await runOnServer(this.servers, server, SWARM_STATE_SCRIPT);

      if (result.code === 0 && result.stdout?.includes('@@nodes')) {
        return { manager: { node, server }, observation: parseSwarmState(result.stdout) };
      }
    }

    return null;
  }

  /** Runs a script on the first manager that answers; null: none does. */
  async onManager(
    swarmId: string,
    script: string,
    options: Parameters<ContainerSwarmServersService['run']>[2] = {},
  ): Promise<Pick<NodeExecResult, 'code' | 'stdout' | 'stderr'> | null> {
    const nodes = await this.nodes.listBySwarmIds([swarmId]);
    const servers = await this.servers.mapByItemId(nodes);

    for (const { server } of managersOf(nodes, servers)) {
      const result = await runOnServer(this.servers, server, script, options);

      if (result.code !== UNREACHABLE_EXIT_CODE) return result;
    }

    return null;
  }
}
