import { NodeAgentsRepository } from '@forepath/decabill/backend/feature-billing-manager';
import type { QueueServiceGroups } from '@forepath/queues';
import { Injectable } from '@nestjs/common';

/** There can be thousands of node agents, so the Queues page only shows how many are online and offline. */
@Injectable()
export class NodeAgentGroupsService implements QueueServiceGroups {
  constructor(private readonly nodeAgents: NodeAgentsRepository) {}

  async list(): Promise<Awaited<ReturnType<QueueServiceGroups['list']>>> {
    return [{ name: 'node-agents', ...(await this.nodeAgents.countByConnection()) }];
  }
}
