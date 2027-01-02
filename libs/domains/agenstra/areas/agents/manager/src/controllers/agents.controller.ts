import type {
  AgentModelsResponseDto,
  AgentResponseDto,
  CreateAgentResponseDto,
  EnvironmentProgressDto,
} from '@agenstra/agents-api';
import { ServiceAccess } from '@forepath/shared/backend/util-access';
import {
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
  Query,
} from '@nestjs/common';

import { CreateAgentDto } from '../dto/create-agent.dto';
import { UpdateAgentDto } from '../dto/update-agent.dto';
import { AgentChangesService } from '../services/agent-changes.service';
import { AgentContainersService } from '../services/agent-containers.service';
import { AgentCreationService } from '../services/agent-creation.service';
import { AgentDetailsService } from '../services/agent-details.service';
import { AgentModelsService } from '../services/agent-models.service';
import { EnvironmentProgressService } from '../services/environment-progress.service';

/**
 * Controller for agent management endpoints.
 * Provides CRUD operations for agents.
 */
@ServiceAccess()
@Controller('agents')
export class AgentsController {
  constructor(
    private readonly details: AgentDetailsService,
    private readonly creation: AgentCreationService,
    private readonly changes: AgentChangesService,
    private readonly containers: AgentContainersService,
    private readonly models: AgentModelsService,
    private readonly environmentProgressService: EnvironmentProgressService,
  ) {}

  /**
   * Get all agents with pagination.
   * @param limit - Maximum number of agents to return (default: 10)
   * @param offset - Number of agents to skip (default: 0)
   * @returns Array of agent response DTOs
   */
  @Get()
  async getAgents(
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
  ): Promise<AgentResponseDto[]> {
    return await this.details.list(limit ?? 10, offset ?? 0);
  }

  /**
   * List active environment provisioning operations (creates and container-recreating updates).
   * Provides the initial snapshot; live changes are pushed via the `environmentProgress` socket event.
   * @returns Running operations, oldest first
   */
  @Get('progress')
  getEnvironmentProgress(): EnvironmentProgressDto[] {
    return this.environmentProgressService.list();
  }

  /**
   * List models available for an agent (provider-specific).
   * Runs inside the agent container when present; otherwise returns an empty map.
   * @param id - The UUID of the agent
   * @returns Map of model id to display name
   */
  @Get(':id/models')
  async listAgentModels(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<AgentModelsResponseDto> {
    return await this.models.list(id);
  }

  /**
   * Get a single agent by ID.
   * @param id - The UUID of the agent
   * @returns The agent response DTO
   */
  @Get(':id')
  async getAgent(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<AgentResponseDto> {
    return await this.details.getDetails(id);
  }

  /**
   * Start all containers for an agent.
   * @param id - The UUID of the agent
   * @returns The agent response DTO
   */
  @Post(':id/start')
  async startAgent(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<AgentResponseDto> {
    return await this.containers.start(id);
  }

  /**
   * Stop all containers for an agent.
   * @param id - The UUID of the agent
   * @returns The agent response DTO
   */
  @Post(':id/stop')
  async stopAgent(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<AgentResponseDto> {
    return await this.containers.stop(id);
  }

  /**
   * Restart all containers for an agent.
   * @param id - The UUID of the agent
   * @returns The agent response DTO
   */
  @Post(':id/restart')
  async restartAgent(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<AgentResponseDto> {
    return await this.containers.restart(id);
  }

  /**
   * Create a new agent.
   * A random password will be generated and returned in the response.
   * @param createAgentDto - Data transfer object for creating an agent
   * @returns The created agent response DTO with generated password
   */
  @Post()
  async createAgent(@Body() createAgentDto: CreateAgentDto): Promise<CreateAgentResponseDto> {
    return await this.creation.create(createAgentDto);
  }

  /**
   * Update an existing agent.
   * @param id - The UUID of the agent to update
   * @param updateAgentDto - Data transfer object for updating an agent
   * @returns The updated agent response DTO
   */
  @Post(':id')
  async updateAgent(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() updateAgentDto: UpdateAgentDto,
  ): Promise<AgentResponseDto> {
    return await this.changes.update(id, updateAgentDto);
  }

  /**
   * Delete an agent by ID.
   * @param id - The UUID of the agent to delete
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteAgent(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<void> {
    await this.containers.remove(id);
  }
}
