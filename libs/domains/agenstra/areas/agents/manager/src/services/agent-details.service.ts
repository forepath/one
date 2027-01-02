import {
  type AgentDescription,
  type AgentDetailsApi,
  type AgentResponseDto,
  type AgentTypeCapabilities,
  DEFAULT_ASSISTANT_TYPE,
  GitRepositorySetupMode,
  type StoredAgent,
} from '@agenstra/agents-api';
import { Injectable } from '@nestjs/common';

import { AgentsRepository } from '../repositories/agents.repository';
import { describeCapabilities } from '../utils/capabilities.utils';

import { AgentIsolationService } from './agent-isolation.service';
import { AgentLifecycleService } from './agent-lifecycle.service';
import { AssistantsService } from './assistants.service';

/** Environments as API clients get them. Other areas add their part. */
@Injectable()
export class AgentDetailsService implements AgentDetailsApi {
  constructor(
    private readonly agents: AgentsRepository,
    private readonly assistants: AssistantsService,
    private readonly lifecycle: AgentLifecycleService,
    private readonly isolation: AgentIsolationService,
  ) {}

  /** The newest first. */
  async list(limit: number, offset: number): Promise<AgentResponseDto[]> {
    const agents = await this.agents.list(limit, offset);
    const descriptions = await this.lifecycle.describeAll(agents);

    return agents.map((agent, index) => this.combine(agent, descriptions[index]));
  }

  async getDetails(id: string): Promise<AgentResponseDto> {
    return await this.describe(await this.agents.getById(id));
  }

  async describe(agent: StoredAgent): Promise<AgentResponseDto> {
    return this.combine(agent, await this.lifecycle.describe(agent));
  }

  /** The password is not part of it. */
  private combine(agent: StoredAgent, { chats, primaryChatId, ...others }: AgentDescription): AgentResponseDto {
    if (!chats || !primaryChatId) throw new Error(`Primary chat session missing for agent ${agent.id}`);

    return {
      id: agent.id,
      name: agent.name,
      description: agent.description,
      ...(agent.handoffProfile ? { handoffProfile: agent.handoffProfile } : {}),
      agentType: agent.agentType,
      capabilities: this.describeAssistant(agent),
      git: this.describeGit(agent),
      chats,
      primaryChatId,
      ...others,
      isolation: this.isolation.describe(agent),
      createdAt: agent.createdAt,
      updatedAt: agent.updatedAt,
    };
  }

  /** `undefined` when the assistant is not installed any more. */
  private describeAssistant(agent: StoredAgent): AgentTypeCapabilities | undefined {
    try {
      return describeCapabilities(this.assistants.getProvider(agent.agentType || DEFAULT_ASSISTANT_TYPE));
    } catch {
      return undefined;
    }
  }

  private describeGit(agent: StoredAgent): AgentResponseDto['git'] {
    if (agent.gitRepositorySetupMode === GitRepositorySetupMode.EMPTY) {
      return { setupMode: GitRepositorySetupMode.EMPTY };
    }

    return agent.gitRepositoryUrl
      ? { repositoryUrl: agent.gitRepositoryUrl, setupMode: GitRepositorySetupMode.CLONE }
      : undefined;
  }
}
