import { AGENSTRA_EVENTS, type AgenstraEventsApi } from '@agenstra/notifications-api';
import {
  AGENT_MANAGER,
  type AgentManagerApi,
  LONG_CALL_TIMEOUT_MS,
  type RelativeAgentManagerCall,
  WORKSPACE_AGENTS,
  type WorkspaceAgentsApi,
  describeIsolationFailure,
} from '@agenstra/workspaces-api';
import {
  AgentEgressDetailsDto,
  AgentEgressEventsPageDto,
  AgentModelsResponseDto,
  AgentResponseDto,
  CreateAgentDto,
  CreateAgentResponseDto,
  DEFAULT_ASSISTANT_TYPE,
  EnvironmentProgressDto,
  UpdateAgentDto,
} from '@forepath/agenstra/backend/feature-agent-manager';
import { ClientAgentCredentialsService } from '@forepath/identity/backend';
import { Inject, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';

import { StatisticsEntityType } from '../entities/statistics-entity-event.entity';
import type { AgentEventType } from '../notifications/agents/agents-events.types';
import { toAgentEvent } from '../notifications/agents/agents-events.utils';
import { AgenstraSearchIndexService } from '../search/agenstra-search-index.service';
import {
  matchesInMemoryListSearch,
  orderItemsBySearchIds,
  sanitizeListSearch,
  tryAgenstraSearchIds,
} from '../search/agenstra-search-list.util';

import { StatisticsService } from './statistics.service';
import { WorkspaceGraphChangeNotifierService } from './workspace-graph-change-notifier.service';

/**
 * Service for proxying agent management requests to client endpoints.
 * Handles authentication (API key or OIDC client credentials token) and forwards requests to the client's agent-manager service.
 */
@Injectable()
export class ClientAgentProxyService {
  private readonly logger = new Logger(ClientAgentProxyService.name);

  constructor(
    @Inject(AGENT_MANAGER) private readonly manager: AgentManagerApi,
    private readonly clientAgentCredentialsService: ClientAgentCredentialsService,
    private readonly statisticsService: StatisticsService,
    private readonly searchIndex: AgenstraSearchIndexService,
    @Optional() @Inject(WORKSPACE_AGENTS) private readonly membership?: WorkspaceAgentsApi,
    @Optional() @Inject(AGENSTRA_EVENTS) private readonly notificationPublisher?: AgenstraEventsApi<AgentEventType>,
    @Optional() private readonly graphChanges?: WorkspaceGraphChangeNotifierService,
  ) {}

  /** Agents of the workspace only: the manager behind it may serve other workspaces too. */
  private async ownAgents(clientId: string, agents: AgentResponseDto[]): Promise<AgentResponseDto[]> {
    return this.membership ? await this.membership.filterMembers(clientId, agents) : agents;
  }

  private async makeRequest<T>(
    clientId: string,
    { url = '', ...call }: RelativeAgentManagerCall,
    scope: 'agents' | 'api' = 'agents',
  ): Promise<T> {
    return await this.manager.request<T>(
      clientId,
      {
        ...call,
        path: `${scope === 'agents' ? '/agents' : ''}${url}`,
        defaultTimeout: LONG_CALL_TIMEOUT_MS,
      },
      {
        logger: this.logger,
        announce: { subject: 'request' },
        // e.g. stale or unavailable container isolation level (agent manager re-validation)
        passConflict: true,
        describeBadRequest: describeIsolationFailure,
        explainTimeout: true,
      },
    );
  }

  /**
   * Egress guard status, effective policy, message filters and recent decisions of one agent.
   */
  async getClientAgentEgress(clientId: string, agentId: string): Promise<AgentEgressDetailsDto> {
    return await this.makeRequest<AgentEgressDetailsDto>(clientId, {
      method: 'GET',
      url: `/${agentId}/egress`,
    });
  }

  /**
   * Page the agent manager's egress decision feed (monotonic `seq` cursor; all agents of the workspace).
   */
  async listClientEgressEvents(clientId: string, afterSeq: string, limit: number): Promise<AgentEgressEventsPageDto> {
    const page = await this.makeRequest<AgentEgressEventsPageDto>(
      clientId,
      {
        method: 'GET',
        url: '/egress/events',
        params: { afterSeq, limit },
        timeout: 60_000,
      },
      'api',
    );

    // The feed is manager-wide: only this workspace's agents (the cursor still advances over the others).
    if (!this.membership || !Array.isArray(page?.events)) {
      return page;
    }

    const membership = this.membership;
    const own = await Promise.all(page.events.map((event) => membership.isMember(clientId, event.agentId)));

    return { ...page, events: page.events.filter((_event, index) => own[index]) };
  }

  /**
   * Get all agents for a specific client with pagination.
   * @param clientId - The UUID of the client
   * @param limit - Maximum number of agents to return
   * @param offset - Number of agents to skip
   * @returns Array of agent response DTOs
   */
  async getClientAgents(clientId: string, limit = 10, offset = 0, search?: string): Promise<AgentResponseDto[]> {
    const sanitized = sanitizeListSearch(search);
    // Pages are cut after filtering to the workspace's agents (manager pages would mix in other workspaces' agents).
    const allOwnAgents = async () =>
      this.ownAgents(
        clientId,
        await this.makeRequest<AgentResponseDto[]>(clientId, { method: 'GET', params: { limit: 1000, offset: 0 } }),
      );

    if (sanitized) {
      const openSearchIds = await tryAgenstraSearchIds(
        this.searchIndex,
        {
          entityType: 'agents',
          query: sanitized,
          clientIds: [clientId],
          limit,
          offset,
        },
        this.logger,
      );

      if (openSearchIds) {
        if (openSearchIds.ids.length === 0) {
          if (openSearchIds.total > 0) {
            return [];
          }
        } else {
          return orderItemsBySearchIds(await allOwnAgents(), openSearchIds.ids);
        }
      }

      return (await allOwnAgents())
        .filter((agent) => matchesInMemoryListSearch(agent, sanitized))
        .slice(offset, offset + limit);
    }

    if (!this.membership) {
      return await this.makeRequest<AgentResponseDto[]>(clientId, {
        method: 'GET',
        params: { limit, offset },
      });
    }

    return (await allOwnAgents()).slice(offset, offset + limit);
  }

  /**
   * Get active environment provisioning operations (create / container-recreating updates) of a client.
   * @param clientId - The UUID of the client
   * @returns Running progress operations, oldest first
   */
  async getClientEnvironmentProgress(clientId: string): Promise<EnvironmentProgressDto[]> {
    const operations = await this.makeRequest<EnvironmentProgressDto[]>(clientId, {
      method: 'GET',
      url: '/progress',
    });

    if (!Array.isArray(operations)) {
      return [];
    }

    // Manager-wide: only operations of this workspace's agents, or of agents it is creating right now.
    if (!this.membership) {
      return operations;
    }

    const membership = this.membership;
    const own = await Promise.all(operations.map((operation) => membership.concernsWorkspace(clientId, operation)));

    return operations.filter((_operation, index) => own[index]);
  }

  /**
   * Get a single agent for a specific client by agent ID.
   * @param clientId - The UUID of the client
   * @param agentId - The UUID of the agent
   * @returns The agent response DTO
   */
  async getClientAgent(clientId: string, agentId: string): Promise<AgentResponseDto> {
    if (this.membership && !(await this.membership.isMember(clientId, agentId))) {
      throw new NotFoundException(`Agent ${agentId} was not found in this workspace`);
    }

    return await this.makeRequest<AgentResponseDto>(clientId, {
      method: 'GET',
      url: `/${agentId}`,
    });
  }

  /**
   * List models available for an agent (proxied to agent-manager).
   * @param clientId - The UUID of the client
   * @param agentId - The UUID of the agent
   * @returns Map of model id to display name
   */
  async listClientAgentModels(clientId: string, agentId: string): Promise<AgentModelsResponseDto> {
    return await this.makeRequest<AgentModelsResponseDto>(clientId, {
      method: 'GET',
      url: `/${agentId}/models`,
    });
  }

  /**
   * Reply to a permission request (proxied to agent-manager).
   */
  async replyClientAgentPermission(
    clientId: string,
    agentId: string,
    permissionId: string,
    body: { reply: 'once' | 'always' | 'reject'; sessionId?: string },
  ): Promise<void> {
    await this.makeRequest<void>(clientId, {
      method: 'POST',
      url: `/${agentId}/permissions/${encodeURIComponent(permissionId)}/reply`,
      data: body,
    });
  }

  /**
   * Reply to (or reject) a question request (proxied to agent-manager).
   */
  async replyClientAgentQuestion(
    clientId: string,
    agentId: string,
    questionId: string,
    body: { answers?: string[]; reply?: 'reject'; sessionId?: string },
  ): Promise<void> {
    await this.makeRequest<void>(clientId, {
      method: 'POST',
      url: `/${agentId}/questions/${encodeURIComponent(questionId)}/reply`,
      data: body,
    });
  }

  /**
   * Create a new agent for a specific client.
   * @param clientId - The UUID of the client
   * @param createAgentDto - Data transfer object for creating an agent
   * @returns The created agent response DTO with generated password
   */
  async createClientAgent(
    clientId: string,
    createAgentDto: CreateAgentDto,
    userId?: string,
  ): Promise<CreateAgentResponseDto> {
    // Progress of the create is shown to this workspace while the agent has no id / credentials yet.
    const releaseCreate = this.membership?.trackCreate(clientId, createAgentDto.name);
    let result: CreateAgentResponseDto;

    try {
      result = await this.makeRequest<CreateAgentResponseDto>(clientId, {
        method: 'POST',
        data: createAgentDto,
      });

      // Persist credentials for socket proxying (they also make the agent a member of this workspace)
      if (result?.id && result?.password) {
        await this.clientAgentCredentialsService.saveCredentials(clientId, result.id, result.password);
        this.membership?.forget(clientId, result.id);
      }
    } finally {
      releaseCreate?.();
    }

    if (result?.id) {
      this.statisticsService
        .recordEntityCreated(
          StatisticsEntityType.AGENT,
          result.id,
          {
            clientId,
            agentType: createAgentDto.agentType ?? DEFAULT_ASSISTANT_TYPE,
            isolationLevel: result.isolation?.level ?? 'standard',
            name: createAgentDto.name,
            description: createAgentDto.description,
          },
          userId,
        )
        .catch(() => undefined);
      this.notificationPublisher?.publish('agent.created', toAgentEvent(clientId, result));
    }

    this.graphChanges?.notify(clientId, 'agent.created');

    return result;
  }

  /**
   * Update an existing agent for a specific client.
   * @param clientId - The UUID of the client
   * @param agentId - The UUID of the agent to update
   * @param updateAgentDto - Data transfer object for updating an agent
   * @returns The updated agent response DTO
   */
  async updateClientAgent(
    clientId: string,
    agentId: string,
    updateAgentDto: UpdateAgentDto,
    userId?: string,
  ): Promise<AgentResponseDto> {
    const result = await this.makeRequest<AgentResponseDto>(clientId, {
      method: 'POST',
      url: `/${agentId}`,
      data: updateAgentDto,
    });

    this.statisticsService
      .recordEntityUpdated(
        StatisticsEntityType.AGENT,
        agentId,
        {
          clientId,
          agentType: result.agentType,
          name: result.name,
          description: result.description,
        },
        userId,
      )
      .catch(() => undefined);
    this.notificationPublisher?.publish('agent.updated', toAgentEvent(clientId, result));
    this.graphChanges?.notify(clientId, 'agent.updated');

    return result;
  }

  /**
   * Delete an agent for a specific client by agent ID.
   * @param clientId - The UUID of the client
   * @param agentId - The UUID of the agent to delete
   */
  async deleteClientAgent(clientId: string, agentId: string, userId?: string): Promise<void> {
    this.statisticsService.recordEntityDeleted(StatisticsEntityType.AGENT, agentId, userId).catch(() => undefined);
    await this.makeRequest<void>(clientId, {
      method: 'DELETE',
      url: `/${agentId}`,
    });
    // Cleanup stored credentials for this client/agent pair
    await this.clientAgentCredentialsService.deleteCredentials(clientId, agentId);
    this.membership?.forget(clientId, agentId);
    this.notificationPublisher?.publish('agent.deleted', toAgentEvent(clientId, { id: agentId }));
    this.graphChanges?.notify(clientId, 'agent.deleted');
  }

  /**
   * Start the agent Docker container.
   * @param clientId - The UUID of the client
   * @param agentId - The UUID of the agent
   * @returns The agent response DTO
   */
  async startClientAgent(clientId: string, agentId: string): Promise<AgentResponseDto> {
    const result = await this.makeRequest<AgentResponseDto>(clientId, {
      method: 'POST',
      url: `/${agentId}/start`,
    });

    this.notificationPublisher?.publish('agent.started', toAgentEvent(clientId, result?.id ? result : { id: agentId }));

    return result;
  }

  /**
   * Stop the agent Docker container.
   * @param clientId - The UUID of the client
   * @param agentId - The UUID of the agent
   * @returns The agent response DTO
   */
  async stopClientAgent(clientId: string, agentId: string): Promise<AgentResponseDto> {
    const result = await this.makeRequest<AgentResponseDto>(clientId, {
      method: 'POST',
      url: `/${agentId}/stop`,
    });

    this.notificationPublisher?.publish('agent.stopped', toAgentEvent(clientId, result?.id ? result : { id: agentId }));

    return result;
  }

  /**
   * Restart the agent Docker container.
   * @param clientId - The UUID of the client
   * @param agentId - The UUID of the agent
   * @returns The agent response DTO
   */
  async restartClientAgent(clientId: string, agentId: string): Promise<AgentResponseDto> {
    const result = await this.makeRequest<AgentResponseDto>(clientId, {
      method: 'POST',
      url: `/${agentId}/restart`,
    });

    this.notificationPublisher?.publish(
      'agent.restarted',
      toAgentEvent(clientId, result?.id ? result : { id: agentId }),
    );

    return result;
  }
}
