import { AGENSTRA_EVENTS, type AgenstraEventsApi } from '@agenstra/notifications-api';
import {
  CreateEnvironmentVariableDto,
  EnvironmentVariableResponseDto,
  UpdateEnvironmentVariableDto,
} from '@forepath/agenstra/backend/feature-agent-manager';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { AgentManagerClient } from '../clients/agent-manager.client';
import type { EnvironmentVariableEventType } from '../notifications/environments/environments-events.types';
import { toEnvironmentVariableEvent } from '../notifications/environments/environments-events.utils';
import type { RelativeAgentManagerCall } from '../types/agent-manager-call.types';

/**
 * Service for proxying agent environment variable requests to client endpoints.
 * Handles authentication (API key or OIDC client credentials token) and forwards environment variable requests to the client's agent-manager service.
 */
@Injectable()
export class ClientAgentEnvironmentVariablesProxyService {
  private readonly logger = new Logger(ClientAgentEnvironmentVariablesProxyService.name);

  constructor(
    private readonly manager: AgentManagerClient,
    @Inject(AGENSTRA_EVENTS) private readonly notificationPublisher: AgenstraEventsApi<EnvironmentVariableEventType>,
  ) {}

  private async makeRequest<T>(
    clientId: string,
    agentId: string,
    { url = '', ...call }: RelativeAgentManagerCall,
  ): Promise<T> {
    return await this.manager.request<T>(
      clientId,
      { ...call, path: `/agents/${agentId}/environment${url}` },
      { logger: this.logger, announce: { subject: 'environment variable request', agentId } },
    );
  }

  /**
   * Get all environment variables for an agent with pagination.
   * @param clientId - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param limit - Maximum number of environment variables to return (default: 50)
   * @param offset - Number of environment variables to skip (default: 0)
   * @returns Array of environment variable response DTOs
   */
  async getEnvironmentVariables(
    clientId: string,
    agentId: string,
    limit = 50,
    offset = 0,
  ): Promise<EnvironmentVariableResponseDto[]> {
    return await this.makeRequest<EnvironmentVariableResponseDto[]>(clientId, agentId, {
      method: 'GET',
      params: { limit, offset },
    });
  }

  /**
   * Get count of environment variables for an agent.
   * @param clientId - The UUID of the client
   * @param agentId - The UUID of the agent
   * @returns Count of environment variables
   */
  async countEnvironmentVariables(clientId: string, agentId: string): Promise<{ count: number }> {
    return await this.makeRequest<{ count: number }>(clientId, agentId, {
      method: 'GET',
      url: '/count',
    });
  }

  /**
   * Create a new environment variable for an agent.
   * @param clientId - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param createDto - Data transfer object for creating an environment variable
   * @returns The created environment variable response DTO
   */
  async createEnvironmentVariable(
    clientId: string,
    agentId: string,
    createDto: CreateEnvironmentVariableDto,
  ): Promise<EnvironmentVariableResponseDto> {
    const created = await this.makeRequest<EnvironmentVariableResponseDto>(clientId, agentId, {
      method: 'POST',
      data: createDto,
    });

    this.notificationPublisher.publish('environment_variable.created', toEnvironmentVariableEvent(clientId, created));

    return created;
  }

  /**
   * Update an existing environment variable.
   * @param clientId - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param id - The UUID of the environment variable to update
   * @param updateDto - Data transfer object for updating an environment variable
   * @returns The updated environment variable response DTO
   */
  async updateEnvironmentVariable(
    clientId: string,
    agentId: string,
    id: string,
    updateDto: UpdateEnvironmentVariableDto,
  ): Promise<EnvironmentVariableResponseDto> {
    const updated = await this.makeRequest<EnvironmentVariableResponseDto>(clientId, agentId, {
      method: 'PUT',
      url: `/${id}`,
      data: updateDto,
    });

    this.notificationPublisher.publish('environment_variable.updated', toEnvironmentVariableEvent(clientId, updated));

    return updated;
  }

  /**
   * Delete an environment variable by ID.
   * @param clientId - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param id - The UUID of the environment variable to delete
   */
  async deleteEnvironmentVariable(clientId: string, agentId: string, id: string): Promise<void> {
    await this.makeRequest<void>(clientId, agentId, {
      method: 'DELETE',
      url: `/${id}`,
    });

    this.notificationPublisher.publish(
      'environment_variable.deleted',
      toEnvironmentVariableEvent(clientId, {
        id,
        agentId,
      }),
    );
  }

  /**
   * Delete all environment variables for an agent.
   * @param clientId - The UUID of the client
   * @param agentId - The UUID of the agent
   * @returns Number of environment variables deleted
   */
  async deleteAllEnvironmentVariables(clientId: string, agentId: string): Promise<{ deletedCount: number }> {
    return await this.makeRequest<{ deletedCount: number }>(clientId, agentId, {
      method: 'DELETE',
    });
  }
}
