import {
  WORKSPACES,
  WORKSPACE_ISOLATION,
  type WorkspaceIsolationApi,
  type WorkspacesApi,
} from '@agenstra/workspaces-api';
import {
  AgentModelsResponseDto,
  AgentResponseDto,
  CreateAgentDto,
  CreateAgentResponseDto,
  UpdateAgentDto,
} from '@forepath/agenstra/backend/feature-agent-manager';
import {
  checkClientAccess,
  ClientUsersRepository,
  ensureClientAccess,
  ensureWorkspaceManagementAccess,
  getUserFromRequest,
  type RequestWithUser,
  RequireScopes,
  SignedIn,
} from '@forepath/identity/backend';
import { boundedPageLimit, boundedPageOffset } from '@forepath/shared/backend/util-security';
import {
  Inject,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Optional,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';

import { WorkspaceSearchIndexService } from '../search/workspace-search-index.service';
import { AssistantConfigurationsService } from '../services/assistant-configurations.service';
import { ClientAgentProxyService } from '../services/client-agent-proxy.service';

/** The agents of a workspace. They live in its agent manager. */
@SignedIn()
@Controller('clients')
export class ClientAgentsController {
  constructor(
    private readonly clientAgentProxyService: ClientAgentProxyService,
    @Inject(WORKSPACES) private readonly clientsRepository: WorkspacesApi,
    private readonly clientUsersRepository: ClientUsersRepository,
    private readonly workspaceSearchIndex: WorkspaceSearchIndexService,
    private readonly assistantConfigurations: AssistantConfigurationsService,
    @Optional() @Inject(WORKSPACE_ISOLATION) private readonly clientIsolation?: WorkspaceIsolationApi,
  ) {}

  /**
   * Get all agents for a specific client with pagination.
   * Only accessible if the user has access to the client.
   * @param id - The UUID of the client
   * @param limit - Maximum number of agents to return (default: 10)
   * @param offset - Number of agents to skip (default: 0)
   * @param req - The request object
   * @returns Array of agent response DTOs
   */
  @Get(':id/agents')
  @RequireScopes('agents:read')
  async getClientAgents(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Query('search') search?: string,
    @Req() req?: RequestWithUser,
  ): Promise<AgentResponseDto[]> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));
    const access = await checkClientAccess(
      this.clientsRepository,
      this.clientUsersRepository,
      id,
      userInfo.userId,
      userInfo.userRole,
      userInfo.isApiKeyAuth,
      { amr: userInfo.amr },
    );

    if (!access.hasAccess) {
      throw new ForbiddenException('You do not have access to this client');
    }

    return await this.clientAgentProxyService.getClientAgents(
      id,
      boundedPageLimit(limit, 10),
      boundedPageOffset(offset),
      search,
    );
  }

  /**
   * List models available for an agent (proxied to the client's agent-manager).
   * Only accessible if the user has access to the client (same rules as get agent).
   * Registered before GET :id/agents/:agentId so paths ending in `/models` resolve to this handler.
   * @param id - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param req - The request object
   * @returns Map of model id to display name
   */
  @Get(':id/agents/:agentId/models')
  @RequireScopes('agents:read')
  async listClientAgentModels(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AgentModelsResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));
    const access = await checkClientAccess(
      this.clientsRepository,
      this.clientUsersRepository,
      id,
      userInfo.userId,
      userInfo.userRole,
      userInfo.isApiKeyAuth,
      { amr: userInfo.amr },
    );

    if (!access.hasAccess) {
      throw new ForbiddenException('You do not have access to this client');
    }

    return await this.clientAgentProxyService.listClientAgentModels(id, agentId);
  }

  /**
   * Get a single agent for a specific client by agent ID.
   * Only accessible if the user has access to the client.
   * @param id - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param req - The request object
   * @returns The agent response DTO
   */
  @Get(':id/agents/:agentId')
  @RequireScopes('agents:read')
  async getClientAgent(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AgentResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));
    const access = await checkClientAccess(
      this.clientsRepository,
      this.clientUsersRepository,
      id,
      userInfo.userId,
      userInfo.userRole,
      userInfo.isApiKeyAuth,
      { amr: userInfo.amr },
    );

    if (!access.hasAccess) {
      throw new ForbiddenException('You do not have access to this client');
    }

    return await this.clientAgentProxyService.getClientAgent(id, agentId);
  }

  /**
   * Update an existing agent for a specific client.
   * Only accessible if the user has access to the client.
   * @param id - The UUID of the client
   * @param agentId - The UUID of the agent to update
   * @param updateAgentDto - Data transfer object for updating an agent
   * @param req - The request object
   * @returns The updated agent response DTO
   */
  @Post(':id/agents/:agentId')
  @RequireScopes('agents:write')
  async updateClientAgent(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Body() updateAgentDto: UpdateAgentDto,
    @Req() req?: RequestWithUser,
  ): Promise<AgentResponseDto> {
    await ensureWorkspaceManagementAccess(this.clientsRepository, this.clientUsersRepository, id, req);
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    return await this.clientAgentProxyService.updateClientAgent(id, agentId, updateAgentDto, userInfo.userId);
  }

  /**
   * Create a new agent for a specific client.
   * Only accessible if the user has access to the client.
   * A random password will be generated and returned in the response.
   * @param id - The UUID of the client
   * @param createAgentDto - Data transfer object for creating an agent
   * @param req - The request object
   * @returns The created agent response DTO with generated password
   */
  @Post(':id/agents')
  @RequireScopes('agents:write')
  async createClientAgent(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() createAgentDto: CreateAgentDto,
    @Req() req?: RequestWithUser,
  ): Promise<CreateAgentResponseDto> {
    await ensureWorkspaceManagementAccess(this.clientsRepository, this.clientUsersRepository, id, req);
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));
    // The egress policy is always derived from the layered agent configuration (never from the request),
    // so the manager can provision the egress guard before the environment first starts.
    const { egress } = await this.assistantConfigurations.buildCreationPlatformPolicy(id, createAgentDto.agentType);
    // Container isolation is validated against the host's current capabilities (stale or unavailable
    // selections are rejected, never downgraded); the selection record is derived server-side.
    const { isolationLevel, capabilityRevision, isolationSelection: _ignored, ...agentFields } = createAgentDto;
    const isolationPlan = this.clientIsolation
      ? await this.clientIsolation.planCreation(id, { isolationLevel, capabilityRevision }, userInfo.userId)
      : null;
    let created: CreateAgentResponseDto;

    try {
      created = await this.clientAgentProxyService.createClientAgent(
        id,
        {
          ...agentFields,
          ...(isolationPlan
            ? isolationPlan.forward
            : {
                ...(isolationLevel ? { isolationLevel } : {}),
                ...(capabilityRevision ? { capabilityRevision } : {}),
              }),
          egressPolicy: egress as unknown as Record<string, unknown>,
        },
        userInfo.userId,
      );
    } catch (error) {
      if (isolationPlan) {
        this.clientIsolation?.notifyCreationFailed(id, isolationPlan, createAgentDto.name, error);
      }

      throw error;
    }

    if (isolationPlan) {
      this.clientIsolation?.notifyCreated(id, isolationPlan, created);
    }

    this.assistantConfigurations.synchronize(id, created.id);

    return created;
  }

  /**
   * Delete an agent for a specific client by agent ID.
   * Only accessible if the user has access to the client.
   * @param id - The UUID of the client
   * @param agentId - The UUID of the agent to delete
   * @param req - The request object
   */
  @Delete(':id/agents/:agentId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScopes('agents:write')
  async deleteClientAgent(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await ensureWorkspaceManagementAccess(this.clientsRepository, this.clientUsersRepository, id, req);
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    await this.clientAgentProxyService.deleteClientAgent(id, agentId, userInfo.userId);
    await this.workspaceSearchIndex.purgeAgent(id, agentId);
    await this.assistantConfigurations.forget(id, agentId);
  }

  /**
   * Start all containers for an agent for a specific client.
   * Only accessible if the user has access to the client.
   * @param id - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param req - The request object
   * @returns The agent response DTO
   */
  @Post(':id/agents/:agentId/start')
  @RequireScopes('agents:write')
  async startClientAgent(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AgentResponseDto> {
    await ensureClientAccess(this.clientsRepository, this.clientUsersRepository, id, req);

    const agent = await this.clientAgentProxyService.startClientAgent(id, agentId);

    this.assistantConfigurations.synchronize(id, agentId);

    return agent;
  }

  /**
   * Stop all containers for an agent for a specific client.
   * Only accessible if the user has access to the client.
   * @param id - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param req - The request object
   * @returns The agent response DTO
   */
  @Post(':id/agents/:agentId/stop')
  @RequireScopes('agents:write')
  async stopClientAgent(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AgentResponseDto> {
    await ensureClientAccess(this.clientsRepository, this.clientUsersRepository, id, req);

    return await this.clientAgentProxyService.stopClientAgent(id, agentId);
  }

  /**
   * Restart all containers for an agent for a specific client.
   * Only accessible if the user has access to the client.
   * @param id - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param req - The request object
   * @returns The agent response DTO
   */
  @Post(':id/agents/:agentId/restart')
  @RequireScopes('agents:write')
  async restartClientAgent(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AgentResponseDto> {
    await ensureClientAccess(this.clientsRepository, this.clientUsersRepository, id, req);

    const agent = await this.clientAgentProxyService.restartClientAgent(id, agentId);

    this.assistantConfigurations.synchronize(id, agentId);

    return agent;
  }
}
