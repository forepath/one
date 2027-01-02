import type {
  AgentHealthOptions,
  AgentInteractions,
  AgentPermissionReply,
  AgentProvider,
  AgentServer,
} from '@forepath/agenstra/backend/util-contributor-host';
import { BadRequestException, Injectable } from '@nestjs/common';

import { AgentProviderFactory } from '../providers/agent-provider.factory';
import { AgentsRepository } from '../repositories/agents.repository';

/** Calls the assistant of an environment, for services that only know the environment. */
@Injectable()
export class AgentAssistantsService {
  constructor(
    private readonly agentsRepository: AgentsRepository,
    private readonly agentProviderFactory: AgentProviderFactory,
  ) {}

  /** The assistant of the environment. Unknown environments get the default one, which reports what is missing. */
  async getAssistant(agentId: string): Promise<AgentProvider> {
    const agent = await this.agentsRepository.findById(agentId);

    return this.agentProviderFactory.getProvider(agent?.agentType ?? '');
  }

  /** Assistants without a server are ready as soon as their container runs. */
  async waitForHealthy(agentId: string, containerId: string, options?: AgentHealthOptions): Promise<void> {
    await (await this.getAssistant(agentId)).server?.waitForHealthy(agentId, containerId, options);
  }

  async getAuthorization(agentId: string, containerId: string): Promise<string> {
    return await (await this.getServer(agentId)).getAuthorization(agentId, containerId);
  }

  /** Every assistant drops what it keeps, so that this needs no database and cannot fail. */
  invalidateConnections(agentId: string): void {
    for (const type of this.agentProviderFactory.getRegisteredTypes()) {
      this.agentProviderFactory.getProvider(type).server?.invalidateConnections(agentId);
    }
  }

  async isToolServerConnected(agentId: string, containerId: string, name: string): Promise<boolean> {
    const { server } = await this.getAssistant(agentId);

    return (await server?.isToolServerConnected(agentId, containerId, name)) ?? false;
  }

  async replyPermission(
    agentId: string,
    containerId: string,
    permissionId: string,
    reply: AgentPermissionReply,
    sessionId?: string,
  ): Promise<string[]> {
    const interactions = await this.getInteractions(agentId);

    return await interactions.replyPermission(agentId, containerId, permissionId, reply, sessionId);
  }

  async replyQuestion(
    agentId: string,
    containerId: string,
    questionId: string,
    answers: string[] | undefined,
    reject: boolean,
    sessionId?: string,
  ): Promise<string[]> {
    const interactions = await this.getInteractions(agentId);

    return await interactions.replyQuestion(agentId, containerId, questionId, answers, reject, sessionId);
  }

  private async getServer(agentId: string): Promise<AgentServer> {
    const { server } = await this.getAssistant(agentId);

    if (!server) {
      throw new BadRequestException('The assistant of this environment has no server');
    }

    return server;
  }

  private async getInteractions(agentId: string): Promise<AgentInteractions> {
    const { interactions } = await this.getAssistant(agentId);

    if (!interactions) {
      throw new BadRequestException('The assistant of this environment asks no questions');
    }

    return interactions;
  }
}
