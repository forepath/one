import type { AgentModelsResponseDto } from '@agenstra/agents-api';
import { CONTAINER_EXEC, type ContainerExecApi } from '@forepath/agenstra/backend/util-contributor-host';
import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';

import { AgentsRepository } from '../repositories/agents.repository';

import { AssistantsService } from './assistants.service';

/** The models that the assistant of an environment can use. */
@Injectable()
export class AgentModelsService {
  private readonly logger = new Logger(AgentModelsService.name);

  constructor(
    private readonly agents: AgentsRepository,
    private readonly assistants: AssistantsService,
    @Inject(CONTAINER_EXEC) private readonly commands: ContainerExecApi,
  ) {}

  /** From the running assistant, or else from its command. Empty when neither answers. */
  async list(id: string): Promise<AgentModelsResponseDto> {
    const { name, agentType, containerId } = await this.agents.getById(id);
    const provider = this.assistants.getProvider(agentType);

    if (!containerId) return {};

    if (provider.listModels && provider.getType() === agentType) {
      try {
        return await provider.listModels(id, containerId);
      } catch (error) {
        const { message, stack } = error as Error;

        this.logger.warn(
          `The assistant of agent ${name} did not list its models, falling back to its command: ${message}`,
          stack,
        );
      }
    }

    const command = provider.getModelsListCommand?.();

    if (!command || !provider.toModelsList) {
      throw new BadRequestException('Provider does not support listing models');
    }

    try {
      const output = await this.commands.sendCommandToContainer(containerId, command);

      return provider.toModelsList(output) || {};
    } catch (error) {
      const { message, stack } = error as Error;

      this.logger.error(`Failed to list models for agent ${name}: ${message}`, stack);

      return {};
    }
  }
}
