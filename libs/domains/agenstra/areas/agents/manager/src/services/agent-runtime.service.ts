import type { AgentRuntimeApi } from '@agenstra/agents-api';
import { Injectable, Logger } from '@nestjs/common';

import { AgentAssistantsService } from './agent-assistants.service';
import { AgentLifecycleService } from './agent-lifecycle.service';

/**
 * What the agent manager knows about the processes in a container is wrong after it was restarted or replaced:
 * connections to the assistant, watchers, and files with access data.
 */
@Injectable()
export class AgentRuntimeService implements AgentRuntimeApi {
  private readonly logger = new Logger(AgentRuntimeService.name);

  constructor(
    private readonly agentAssistants: AgentAssistantsService,
    private readonly lifecycle: AgentLifecycleService,
  ) {}

  invalidateConnections(agentId: string): void {
    this.agentAssistants.invalidateConnections(agentId);
  }

  async waitForHealthy(agentId: string, containerId: string): Promise<boolean> {
    try {
      await this.agentAssistants.waitForHealthy(agentId, containerId);

      return true;
    } catch (error) {
      this.logger.warn(
        `Health check of the assistant failed after environment update for agent ${agentId}: ${(error as Error).message}`,
      );

      return false;
    }
  }

  async restoreCredentials(agentId: string, containerId: string): Promise<void> {
    await this.lifecycle.restoreCredentials(agentId, containerId);
  }

  async reattach(agentId: string): Promise<void> {
    await this.lifecycle.reattach(agentId);
  }
}
