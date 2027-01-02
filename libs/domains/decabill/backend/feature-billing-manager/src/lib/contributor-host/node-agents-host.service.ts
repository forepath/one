import type { NodeAgentsApi } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { NodeAgentMetricSamplesRepository } from '../node-agents/repositories/node-agent-misc.repositories';
import { NodeAgentsRepository } from '../node-agents/repositories/node-agents.repository';

/** Tells contributors which servers report their own metrics. */
@Injectable()
export class NodeAgentsHostService implements NodeAgentsApi {
  constructor(
    private readonly agents: NodeAgentsRepository,
    private readonly samples: NodeAgentMetricSamplesRepository,
  ) {}

  async findEnrolledServiceIds(serviceIds: readonly string[]): Promise<Set<string>> {
    const agents = await this.agents.findForItems([...serviceIds]);

    return new Set(
      agents.flatMap(({ status, subscriptionItemId }) => (status === 'enrolled' ? [subscriptionItemId] : [])),
    );
  }

  async findLastReport(serviceId: string, from: Date, to: Date): Promise<Date | null> {
    return (await this.samples.findInRange(serviceId, from, to)).at(-1)?.collectedAt ?? null;
  }
}
