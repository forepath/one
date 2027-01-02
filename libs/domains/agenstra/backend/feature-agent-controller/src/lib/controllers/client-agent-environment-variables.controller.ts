import { WORKSPACES, type WorkspacesApi } from '@agenstra/workspaces-api';
import {
  CreateEnvironmentVariableDto,
  EnvironmentVariableResponseDto,
  UpdateEnvironmentVariableDto,
} from '@forepath/agenstra/backend/feature-agent-manager';
import {
  ClientUsersRepository,
  ensureClientAccess,
  ensureWorkspaceManagementAccess,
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
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';

import { ClientAgentEnvironmentVariablesProxyService } from '../services/client-agent-environment-variables-proxy.service';

/** Environment variables of an agent. */
@SignedIn()
@Controller('clients')
export class ClientAgentEnvironmentVariablesController {
  constructor(
    private readonly clientAgentEnvironmentVariablesProxyService: ClientAgentEnvironmentVariablesProxyService,
    @Inject(WORKSPACES) private readonly clientsRepository: WorkspacesApi,
    private readonly clientUsersRepository: ClientUsersRepository,
  ) {}

  /**
   * Get all environment variables for an agent with pagination (proxied).
   * Only accessible if the user has access to the client.
   * @param id - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param limit - Maximum number of environment variables to return (default: 50)
   * @param offset - Number of environment variables to skip (default: 0)
   * @param req - The request object
   * @returns Array of environment variable response DTOs
   */
  @Get(':id/agents/:agentId/environment')
  @RequireScopes('agent_environment:read')
  async getClientAgentEnvironmentVariables(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Req() req?: RequestWithUser,
  ): Promise<EnvironmentVariableResponseDto[]> {
    await ensureClientAccess(this.clientsRepository, this.clientUsersRepository, id, req);

    return await this.clientAgentEnvironmentVariablesProxyService.getEnvironmentVariables(
      id,
      agentId,
      boundedPageLimit(limit, 50),
      boundedPageOffset(offset),
    );
  }

  /**
   * Get count of environment variables for an agent (proxied).
   * Only accessible if the user has access to the client.
   * @param id - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param req - The request object
   * @returns Count of environment variables
   */
  @Get(':id/agents/:agentId/environment/count')
  @RequireScopes('agent_environment:read')
  async countClientAgentEnvironmentVariables(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Req() req?: RequestWithUser,
  ): Promise<{ count: number }> {
    await ensureClientAccess(this.clientsRepository, this.clientUsersRepository, id, req);

    return await this.clientAgentEnvironmentVariablesProxyService.countEnvironmentVariables(id, agentId);
  }

  /**
   * Create a new environment variable for an agent (proxied).
   * Only accessible if the user has access to the client.
   * @param id - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param createDto - Data transfer object for creating an environment variable
   * @param req - The request object
   * @returns The created environment variable response DTO
   */
  @Post(':id/agents/:agentId/environment')
  @HttpCode(HttpStatus.CREATED)
  @RequireScopes('agent_environment:write')
  async createClientAgentEnvironmentVariable(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Body() createDto: CreateEnvironmentVariableDto,
    @Req() req?: RequestWithUser,
  ): Promise<EnvironmentVariableResponseDto> {
    await ensureWorkspaceManagementAccess(this.clientsRepository, this.clientUsersRepository, id, req);

    return await this.clientAgentEnvironmentVariablesProxyService.createEnvironmentVariable(id, agentId, createDto);
  }

  /**
   * Update an existing environment variable (proxied).
   * Only accessible if the user has access to the client.
   * @param id - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param envVarId - The UUID of the environment variable to update
   * @param updateDto - Data transfer object for updating an environment variable
   * @param req - The request object
   * @returns The updated environment variable response DTO
   */
  @Put(':id/agents/:agentId/environment/:envVarId')
  @RequireScopes('agent_environment:write')
  async updateClientAgentEnvironmentVariable(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Param('envVarId', new ParseUUIDPipe({ version: '4' })) envVarId: string,
    @Body() updateDto: UpdateEnvironmentVariableDto,
    @Req() req?: RequestWithUser,
  ): Promise<EnvironmentVariableResponseDto> {
    await ensureWorkspaceManagementAccess(this.clientsRepository, this.clientUsersRepository, id, req);

    return await this.clientAgentEnvironmentVariablesProxyService.updateEnvironmentVariable(
      id,
      agentId,
      envVarId,
      updateDto,
    );
  }

  /**
   * Delete an environment variable by ID (proxied).
   * Only accessible if the user has access to the client.
   * @param id - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param envVarId - The UUID of the environment variable to delete
   * @param req - The request object
   */
  @Delete(':id/agents/:agentId/environment/:envVarId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScopes('agent_environment:write')
  async deleteClientAgentEnvironmentVariable(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Param('envVarId', new ParseUUIDPipe({ version: '4' })) envVarId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await ensureWorkspaceManagementAccess(this.clientsRepository, this.clientUsersRepository, id, req);
    await this.clientAgentEnvironmentVariablesProxyService.deleteEnvironmentVariable(id, agentId, envVarId);
  }

  /**
   * Delete all environment variables for an agent (proxied).
   * Only accessible if the user has access to the client.
   * @param id - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param req - The request object
   * @returns Number of environment variables deleted
   */
  @Delete(':id/agents/:agentId/environment')
  @HttpCode(HttpStatus.OK)
  @RequireScopes('agent_environment:write')
  async deleteAllClientAgentEnvironmentVariables(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Req() req?: RequestWithUser,
  ): Promise<{ deletedCount: number }> {
    await ensureWorkspaceManagementAccess(this.clientsRepository, this.clientUsersRepository, id, req);

    return await this.clientAgentEnvironmentVariablesProxyService.deleteAllEnvironmentVariables(id, agentId);
  }
}
