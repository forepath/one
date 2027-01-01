import {
  AgentEgressDetailsDto,
  AgentEgressEventsPageDto,
  AgentModelsResponseDto,
  AgentResponseDto,
  ConfigResponseDto,
  CreateAgentDto,
  CreateAgentResponseDto,
  EnvironmentProgressDto,
  UpdateAgentDto,
  HostIsolationCapabilitiesDto,
  ISOLATION_RUNTIME_FAILURE_CODE,
  isIsolationLevel,
} from '@forepath/agenstra/backend/feature-agent-manager';
import { AuthenticationType, ClientAgentCredentialsService } from '@forepath/identity/backend';
import {
  BadRequestException,
  ConflictException,
  forwardRef,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import axios, { AxiosError, AxiosRequestConfig } from 'axios';

import type { ClientPingResponseDto } from '../dto/client-ping-response.dto';
import { StatisticsEntityType } from '../entities/statistics-entity-event.entity';
import { AgenstraNotificationPublisher } from '../notifications/agenstra-notification.publisher';
import { ClientsRepository } from '../repositories/clients.repository';
import { AgenstraSearchIndexService } from '../search/agenstra-search-index.service';
import {
  matchesInMemoryListSearch,
  orderItemsBySearchIds,
  sanitizeListSearch,
  tryAgenstraSearchIds,
} from '../search/agenstra-search-list.util';
import { getClientEndpointTlsPolicy, validateClientEndpointWithDnsOrThrow } from '../utils/client-endpoint-security';
import { createClientMtlsAuthorizationHeader } from '../utils/client-mtls-authorization';
import { buildClientProxyRequestHeaders } from '../utils/client-proxy-request-headers';
import { describeUpstreamFailure } from '../utils/upstream-error-log.utils';

import { AgentManagerInstanceScrapeService } from './agent-manager-instance-scrape.service';
import { ClientAgentMembershipService } from './client-agent-membership.service';
import { ClientsService } from './clients.service';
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
    @Inject(forwardRef(() => ClientsService))
    private readonly clientsService: ClientsService,
    private readonly clientsRepository: ClientsRepository,
    private readonly clientAgentCredentialsService: ClientAgentCredentialsService,
    private readonly statisticsService: StatisticsService,
    private readonly searchIndex: AgenstraSearchIndexService,
    @Optional() private readonly membership?: ClientAgentMembershipService,
    @Optional() private readonly notificationPublisher?: AgenstraNotificationPublisher,
    @Optional() private readonly graphChanges?: WorkspaceGraphChangeNotifierService,
    @Optional() private readonly managerStates?: AgentManagerInstanceScrapeService,
  ) {}

  /** Agents of the workspace only: the manager behind it may serve other workspaces too. */
  private async ownAgents(clientId: string, agents: AgentResponseDto[]): Promise<AgentResponseDto[]> {
    return this.membership ? await this.membership.filterMembers(clientId, agents) : agents;
  }

  /**
   * Get authentication header for a client.
   * @param clientId - The UUID of the client
   * @returns Authorization header value
   * @throws BadRequestException if client authentication is not properly configured
   */
  private async getAuthHeader(clientId: string): Promise<string> {
    const clientEntity = await this.clientsRepository.findByIdOrThrow(clientId);

    if (clientEntity.authenticationType === AuthenticationType.API_KEY) {
      if (!clientEntity.apiKey) {
        throw new BadRequestException('API key is not configured for this client');
      }

      return `Bearer ${clientEntity.apiKey}`;
    } else if (clientEntity.authenticationType === AuthenticationType.OIDC) {
      const token = await this.clientsService.getAccessToken(clientId);

      return `Bearer ${token}`;
    } else if (clientEntity.authenticationType === AuthenticationType.MTLS) {
      return createClientMtlsAuthorizationHeader(clientEntity);
    } else {
      throw new BadRequestException(`Unsupported authentication type: ${clientEntity.authenticationType}`);
    }
  }

  /**
   * Build the base URL for agent API requests.
   * @param endpoint - The client's endpoint URL
   * @returns The base URL for agent API requests
   */
  private buildAgentApiUrl(endpoint: string): string {
    // Remove trailing slash if present
    const baseUrl = endpoint.replace(/\/$/, '');

    // Ensure /api/agents path
    return `${baseUrl}/api/agents`;
  }

  /**
   * Build the base URL for config API requests.
   * @param endpoint - The client's endpoint URL
   * @returns The base URL for config API requests
   */
  private buildConfigApiUrl(endpoint: string): string {
    // Remove trailing slash if present
    const baseUrl = endpoint.replace(/\/$/, '');

    // Ensure /api/config path
    return `${baseUrl}/api/config`;
  }

  /**
   * Make an HTTP request to the client's agent-manager service.
   * @param clientId - The UUID of the client
   * @param config - Axios request configuration
   * @returns The response data
   * @throws NotFoundException if client is not found
   * @throws BadRequestException if request fails
   */
  private async makeRequest<T>(
    clientId: string,
    config: AxiosRequestConfig,
    scope: 'agents' | 'api' = 'agents',
  ): Promise<T> {
    const clientEntity = await this.clientsRepository.findByIdOrThrow(clientId);

    await validateClientEndpointWithDnsOrThrow(clientEntity.endpoint);
    const authHeader = await this.getAuthHeader(clientId);
    const baseUrl =
      scope === 'agents'
        ? this.buildAgentApiUrl(clientEntity.endpoint)
        : `${clientEntity.endpoint.replace(/\/$/, '')}/api`;
    const tlsPolicy = getClientEndpointTlsPolicy(this.logger);

    try {
      this.logger.debug(`Proxying request to ${baseUrl}${config.url || ''} for client ${clientId}`);

      const response = await axios.request<T>({
        ...config,
        url: config.url ? `${baseUrl}${config.url}` : baseUrl,
        headers: buildClientProxyRequestHeaders(config.headers, authHeader),
        validateStatus: (status) => status < 500, // Don't throw on 4xx errors
        timeout: config.timeout ?? (process.env.REQUEST_TIMEOUT ? parseInt(process.env.REQUEST_TIMEOUT) : 600000), // 10 minutes timeout for long-running processes
        httpsAgent: baseUrl.startsWith('https://')
          ? new (require('https').Agent)({
              rejectUnauthorized: tlsPolicy.rejectUnauthorized,
            })
          : undefined,
      });

      // Handle error responses
      if (response.status >= 400) {
        const errorMessage = (response.data as { message?: string })?.message || 'Request failed';

        this.logger.error(
          `Request to ${baseUrl}${config.url || ''} failed with status ${response.status}: ${errorMessage}`,
        );

        if (response.status === 404) {
          throw new NotFoundException(errorMessage);
        } else if (response.status === 400) {
          throw new BadRequestException(this.isolationRuntimeFailureBody(response.data, errorMessage) ?? errorMessage);
        } else if (response.status === 409) {
          // e.g. stale or unavailable container isolation level (agent manager re-validation)
          throw new ConflictException(errorMessage);
        } else {
          throw new BadRequestException(`Request failed: ${errorMessage}`);
        }
      }

      return response.data;
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException ||
        error instanceof ConflictException
      ) {
        throw error;
      }

      const axiosError = error as AxiosError;

      if (axiosError.response) {
        const errorMessage =
          (axiosError.response.data as { message?: string })?.message || axiosError.message || 'Request failed';

        this.logger.error(
          describeUpstreamFailure(`${baseUrl}${config.url || ''}`, axiosError.response.status, errorMessage),
        );

        if (axiosError.response.status === 404) {
          throw new NotFoundException(errorMessage);
        } else if (axiosError.response.status === 400) {
          throw new BadRequestException(errorMessage);
        } else {
          throw new BadRequestException(`Request failed: ${errorMessage}`);
        }
      } else if (axiosError.request) {
        // Check for timeout errors
        if (axiosError.code === 'ECONNABORTED' || axiosError.message?.includes('timeout')) {
          this.logger.error(
            `Request to ${baseUrl}${config.url || ''} timed out after 10 minutes for client ${clientId}`,
          );
          throw new BadRequestException(
            'Request timed out after 10 minutes. The operation may still be processing on the remote server.',
          );
        }

        this.logger.error(`No response received from ${baseUrl}${config.url || ''}: ${axiosError.message}`);
        throw new BadRequestException(`Failed to connect to client endpoint: ${axiosError.message}`);
      } else {
        this.logger.error(`Error setting up request to ${baseUrl}${config.url || ''}: ${axiosError.message}`);
        throw new BadRequestException(`Request setup failed: ${axiosError.message}`);
      }
    }
  }

  /**
   * Container isolation capabilities of the workspace host (`GET /api/isolation`).
   */
  async getClientIsolation(clientId: string): Promise<HostIsolationCapabilitiesDto> {
    return await this.makeRequest<HostIsolationCapabilitiesDto>(
      clientId,
      { method: 'GET', url: '/isolation', timeout: 10_000 },
      'api',
    );
  }

  /**
   * Body of a gVisor runtime failure of the agent manager (`code: E_ISOLATION_RUNTIME_FAILED`), passed
   * through with its machine-readable fields; `null` for every other error (forwarded as message only).
   */
  private isolationRuntimeFailureBody(
    data: unknown,
    message: string,
  ): { statusCode: number; error: string; message: string; code: string; isolationLevel?: string } | null {
    if (!data || typeof data !== 'object' || (data as { code?: unknown }).code !== ISOLATION_RUNTIME_FAILURE_CODE) {
      return null;
    }

    const isolationLevel = (data as { isolationLevel?: unknown }).isolationLevel;

    return {
      statusCode: 400,
      error: 'Bad Request',
      message,
      code: ISOLATION_RUNTIME_FAILURE_CODE,
      ...(isIsolationLevel(isolationLevel) ? { isolationLevel } : {}),
    };
  }

  /**
   * Re-probe the container isolation capabilities of the workspace host (`POST /api/isolation/probe`).
   */
  async probeClientIsolation(clientId: string): Promise<HostIsolationCapabilitiesDto> {
    return await this.makeRequest<HostIsolationCapabilitiesDto>(
      clientId,
      { method: 'POST', url: '/isolation/probe', timeout: 5 * 60_000 },
      'api',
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
   * Reply to an OpenCode permission request (proxied to agent-manager).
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
   * Reply to (or reject) an OpenCode question request (proxied to agent-manager).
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
            agentType: createAgentDto.agentType ?? 'opencode',
            isolationLevel: result.isolation?.level ?? 'standard',
            name: createAgentDto.name,
            description: createAgentDto.description,
          },
          userId,
        )
        .catch(() => undefined);
      this.notificationPublisher?.publishAgent('agent.created', clientId, result);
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
    this.notificationPublisher?.publishAgent('agent.updated', clientId, result);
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
    this.notificationPublisher?.publishAgent('agent.deleted', clientId, { id: agentId, clientId });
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

    this.notificationPublisher?.publishAgent(
      'agent.started',
      clientId,
      result?.id ? result : { id: agentId, clientId },
    );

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

    this.notificationPublisher?.publishAgent(
      'agent.stopped',
      clientId,
      result?.id ? result : { id: agentId, clientId },
    );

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

    this.notificationPublisher?.publishAgent(
      'agent.restarted',
      clientId,
      result?.id ? result : { id: agentId, clientId },
    );

    return result;
  }

  /**
   * Reachability check of the workspace's agent-manager via its public health endpoint (`GET /api/health`).
   * Never throws: failures are reported as `{ reachable: false, error }` and logged at debug level only, so
   * pinging a list of workspaces cannot flood the logs.
   */
  async pingClient(clientId: string): Promise<ClientPingResponseDto> {
    const ping = () => this.askHealthEndpoint(clientId);

    return this.managerStates ? await this.managerStates.reachability(clientId, ping) : await ping();
  }

  private async askHealthEndpoint(clientId: string): Promise<ClientPingResponseDto> {
    const checkedAt = new Date().toISOString();
    const timeoutMs = Number.parseInt(process.env.CLIENT_PING_TIMEOUT_MS ?? '', 10) || 5000;

    try {
      const clientEntity = await this.clientsRepository.findByIdOrThrow(clientId);

      await validateClientEndpointWithDnsOrThrow(clientEntity.endpoint);
      const url = `${clientEntity.endpoint.replace(/\/$/, '')}/api/health`;
      const tlsPolicy = getClientEndpointTlsPolicy(this.logger);
      const response = await axios.request({
        method: 'GET',
        url,
        validateStatus: () => true,
        timeout: timeoutMs,
        httpsAgent: url.startsWith('https://')
          ? new (require('https').Agent)({ rejectUnauthorized: tlsPolicy.rejectUnauthorized })
          : undefined,
      });

      if (response.status >= 200 && response.status < 300) {
        return { reachable: true, checkedAt };
      }

      return { reachable: false, error: `Workspace health check failed (HTTP ${response.status})`, checkedAt };
    } catch (error) {
      const axiosError = error as AxiosError;
      const message =
        axiosError.code === 'ECONNABORTED' || axiosError.message?.includes('timeout')
          ? `Workspace did not respond within ${Math.round(timeoutMs / 1000)}s`
          : `Failed to connect to client endpoint: ${axiosError.message ?? String(error)}`;

      this.logger.debug(`Ping failed for client ${clientId}: ${message}`);

      return { reachable: false, error: message, checkedAt };
    }
  }

  /**
   * Get configuration from the client's agent-manager service.
   * Returns undefined if the request fails (e.g., agent-manager is unreachable).
   * @param clientId - The UUID of the client
   * @returns The config response DTO, or undefined if the request fails
   */
  async getClientConfig(clientId: string): Promise<ConfigResponseDto | undefined> {
    try {
      const clientEntity = await this.clientsRepository.findByIdOrThrow(clientId);

      await validateClientEndpointWithDnsOrThrow(clientEntity.endpoint);
      const authHeader = await this.getAuthHeader(clientId);
      const baseUrl = this.buildConfigApiUrl(clientEntity.endpoint);
      const tlsPolicy = getClientEndpointTlsPolicy(this.logger);

      this.logger.debug(`Fetching config from ${baseUrl} for client ${clientId}`);

      const response = await axios.request<ConfigResponseDto>({
        method: 'GET',
        url: baseUrl,
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
        },
        validateStatus: (status) => status < 500, // Don't throw on 4xx errors
        timeout: 5000, // 5 second timeout
        httpsAgent: baseUrl.startsWith('https://')
          ? new (require('https').Agent)({
              rejectUnauthorized: tlsPolicy.rejectUnauthorized,
            })
          : undefined,
      });

      // Handle error responses
      if (response.status >= 400) {
        this.logger.warn(`Failed to fetch config from ${baseUrl} for client ${clientId}: status ${response.status}`);

        return undefined;
      }

      return response.data;
    } catch (error) {
      // Log but don't throw - config is optional
      const axiosError = error as AxiosError;

      if (axiosError.response) {
        this.logger.warn(
          `Failed to fetch config for client ${clientId}: ${axiosError.response.status} ${axiosError.message}`,
        );
      } else if (axiosError.request) {
        this.logger.warn(`No response received when fetching config for client ${clientId}: ${axiosError.message}`);
      } else {
        this.logger.warn(`Error setting up config request for client ${clientId}: ${axiosError.message}`);
      }

      return undefined;
    }
  }
}
