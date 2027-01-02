import { expandProviderPathTildeInContainer } from '@agenstra/agents-api';
import {
  type AgentAssistantsApi,
  type AgentHealthOptions,
  type AgentInteractions,
  type AgentPermissionReply,
  type AgentProvider,
  type AgentServer,
  CONTAINER_ADDRESSES,
  CONTAINER_EXEC,
  type ContainerAddressesApi,
  type ContainerExecApi,
} from '@forepath/agenstra/backend/util-contributor-host';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';

import { CONTAINER_USER } from '../constants/agent-creation.constants';
import { AgentsRepository } from '../repositories/agents.repository';
import { escapeForShell } from '../utils/shell.utils';

import { AssistantsService } from './assistants.service';

/** Calls the assistant of an environment, for services that only know the environment. */
@Injectable()
export class AgentAssistantsService implements AgentAssistantsApi {
  constructor(
    private readonly agents: AgentsRepository,
    private readonly assistants: AssistantsService,
    @Inject(CONTAINER_EXEC) private readonly commands: ContainerExecApi,
    @Inject(CONTAINER_ADDRESSES) private readonly addresses: ContainerAddressesApi,
  ) {}

  /** The assistant of the environment. Unknown environments get the default one, which reports what is missing. */
  async getAssistant(agentId: string): Promise<AgentProvider> {
    const agent = await this.agents.findById(agentId);

    return this.assistants.getProvider(agent?.agentType ?? '');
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
    for (const type of this.assistants.getRegisteredTypes()) {
      this.assistants.getProvider(type).server?.invalidateConnections(agentId);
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

  /** Assistants keep it in the home folder of the container, which is empty at first. */
  async ensureConfigurationFolder(containerId: string, agentType: string): Promise<void> {
    const path = this.assistants.getProvider(agentType).getConfigBasePath?.()?.trim();

    if (!path) return;

    const expanded = await expandProviderPathTildeInContainer(path, containerId, (id) =>
      this.addresses.getContainerHomeDirectory(id),
    );
    const folder = escapeForShell(expanded);

    await this.commands.sendCommandToContainer(containerId, `sh -c "mkdir -p -- ${folder}"`, undefined, true);
    await this.commands.sendCommandToContainer(
      containerId,
      `sh -c "chown -R ${CONTAINER_USER}:${CONTAINER_USER} -- ${folder}"`,
      undefined,
      true,
      { user: '0' },
    );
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
