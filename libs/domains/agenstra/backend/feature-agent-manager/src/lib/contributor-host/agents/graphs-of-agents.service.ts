import type { AgentContextNames, AgentLifecycleHook } from '@agenstra/agents-api';
import { Injectable } from '@nestjs/common';

import { AgentGraphReferencesService } from '../../services/agent-graph-references.service';

/** The graph shows what the assistant loads in every prompt. Moves with the area `graphs`. */
@Injectable()
export class GraphsOfAgentsService implements AgentLifecycleHook {
  readonly key = 'graphs';

  constructor(private readonly references: AgentGraphReferencesService) {}

  configurationApplied(agentId: string, names: AgentContextNames): void {
    void this.references.captureImplicitContext(agentId, names);
  }
}
