import type { AgentSidecar, StoredAgent } from '@agenstra/agents-api';
import { agentWorkerContainerName } from '@agenstra/containers-api';
import { CONTAINERS, type ContainersApi } from '@forepath/agenstra/backend/util-contributor-host';
import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';

import { LEGACY_SIDECAR_IMAGES } from '../constants/agent-creation.constants';
import { AgentsRepository } from '../repositories/agents.repository';

import { AgentLifecycleService } from './agent-lifecycle.service';

/**
 * Restarts the containers of all environments when the agent manager starts, so that their folders are mounted
 * correctly. A container that fails does not keep the agent manager or the others from starting. Only a missing hook
 * does, because then the containers would run without protection.
 */
@Injectable()
export class AgentsStartupService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AgentsStartupService.name);

  constructor(
    private readonly agents: AgentsRepository,
    private readonly lifecycle: AgentLifecycleService,
    @Inject(CONTAINERS) private readonly containers: ContainersApi,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    this.lifecycle.assertComplete();
    await this.removeLegacySidecars();
    await this.renameContainers();
    await this.restartContainers();
  }

  private async removeLegacySidecars(): Promise<void> {
    try {
      const removed = await this.containers.removeContainersByImageNameSubstring(LEGACY_SIDECAR_IMAGES);

      if (removed > 0) this.logger.log(`Removed ${removed} legacy SSH/VNC sidecar container(s)`);
    } catch (error) {
      const { message, stack } = error as Error;

      this.logger.warn(`Failed to remove legacy SSH/VNC sidecar containers: ${message}`, stack);
    }
  }

  /** Containers of earlier releases get the names that new ones have. They keep running meanwhile. */
  private async renameContainers(): Promise<void> {
    let agents: StoredAgent[];

    try {
      agents = await this.agents.listWithContainers();
    } catch (error) {
      this.logger.warn(`Skipping container name normalization: ${(error as Error).message}`);

      return;
    }

    for (const agent of agents) {
      const worker = { containerId: agent.containerId ?? '', name: agentWorkerContainerName(agent.id) };

      for (const container of [worker, ...this.lifecycle.listSidecars(agent)]) {
        if (container.containerId) await this.rename(agent.id, container);
      }
    }
  }

  private async rename(agentId: string, { containerId, name }: AgentSidecar): Promise<void> {
    const shortId = containerId.slice(0, 12);

    try {
      const result = await this.containers.renameContainerIfNeeded(containerId, name);

      if (result === 'renamed') this.logger.log(`Renamed container ${shortId} of agent ${agentId} to ${name}`);

      if (result === 'conflict') this.logger.warn(`Cannot rename container ${shortId} to ${name}: name already in use`);
    } catch (error) {
      this.logger.warn(`Failed to rename container ${shortId}: ${(error as Error).message}`);
    }
  }

  private async restartContainers(): Promise<void> {
    try {
      const agents = await this.agents.listWithContainers();
      const restarted = new Set<string>();

      for (const agent of agents) {
        if (agent.containerId && !restarted.has(agent.containerId) && (await this.restart(agent, agent.containerId))) {
          restarted.add(agent.containerId);
        }
      }

      this.logger.log(`Restarted ${restarted.size} of ${agents.length} container(s) of environments`);
    } catch (error) {
      const { message, stack } = error as Error;

      this.logger.error(`Error during container restart process: ${message}`, stack);
    }
  }

  private async restart(agent: StoredAgent, containerId: string): Promise<boolean> {
    try {
      await this.lifecycle.beforeRestart(agent);
      await this.containers.restartContainer(containerId);

      return true;
    } catch (error) {
      const { message, stack } = error as Error;

      this.logger.error(`Failed to restart agent container ${containerId} for agent ${agent.name}: ${message}`, stack);

      return false;
    }
  }
}
