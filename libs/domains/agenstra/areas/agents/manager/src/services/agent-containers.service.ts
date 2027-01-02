import type { AgentResponseDto, StoredAgent } from '@agenstra/agents-api';
import { CONTAINERS, type ContainersApi } from '@forepath/agenstra/backend/util-contributor-host';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { AgentsRepository } from '../repositories/agents.repository';

import { AgentAssistantsService } from './agent-assistants.service';
import { AgentDetailsService } from './agent-details.service';
import { AgentLifecycleService } from './agent-lifecycle.service';

/** Starts, stops, restarts and removes environments. Those without a container only run the steps of other areas. */
@Injectable()
export class AgentContainersService {
  private readonly logger = new Logger(AgentContainersService.name);

  constructor(
    private readonly agents: AgentsRepository,
    private readonly lifecycle: AgentLifecycleService,
    @Inject(CONTAINERS) private readonly containers: ContainersApi,
    private readonly agentAssistants: AgentAssistantsService,
    private readonly details: AgentDetailsService,
  ) {}

  async start(id: string): Promise<AgentResponseDto> {
    const agent = await this.agents.getById(id);

    await this.change(agent, 'start', async (containerId) => {
      await this.lifecycle.beforeStart(agent);
      await this.containers.startContainer(containerId);
    });
    await this.waitForHealthy(agent, 'start');

    return await this.details.describe(agent);
  }

  async stop(id: string): Promise<AgentResponseDto> {
    const agent = await this.agents.getById(id);

    await this.change(agent, 'stop', (containerId) => this.containers.stopContainer(containerId));
    await this.lifecycle.afterStop(agent);

    return await this.details.describe(agent);
  }

  async restart(id: string): Promise<AgentResponseDto> {
    const agent = await this.agents.getById(id);

    await this.change(agent, 'restart', async (containerId) => {
      await this.lifecycle.beforeRestart(agent);
      await this.containers.restartContainer(containerId);
    });
    await this.waitForHealthy(agent, 'restart');

    return await this.details.describe(agent);
  }

  /** Also works when the container cannot be removed, so that no broken environment is left in the list. */
  async remove(id: string): Promise<void> {
    const agent = await this.agents.getById(id);

    await this.lifecycle.beforeRemove(agent);

    if (agent.containerId) {
      await this.containers.deleteContainer(agent.containerId).catch((error: unknown) => {
        this.logger.error(`Failed to delete container ${agent.containerId}: ${error}`);
      });
    }

    await this.lifecycle.containerRemoved(agent);
    await this.agents.delete(id);
  }

  private async change(
    { containerId, name }: StoredAgent,
    action: 'start' | 'stop' | 'restart',
    run: (containerId: string) => Promise<void>,
  ): Promise<void> {
    if (!containerId) return;

    try {
      await run(containerId);
    } catch (error) {
      const { message, stack } = error as Error;

      this.logger.error(`Failed to ${action} agent container ${containerId} for agent ${name}: ${message}`, stack);

      throw error;
    }
  }

  /** The container runs, so that a slow assistant is no error. */
  private async waitForHealthy({ id, containerId }: StoredAgent, action: 'start' | 'restart'): Promise<void> {
    if (!containerId) return;

    try {
      await this.agentAssistants.waitForHealthy(id, containerId);
    } catch (error) {
      this.logger.warn(
        `Health check of the assistant failed after ${action} for agent ${id}: ${(error as Error).message}`,
      );
    }
  }
}
