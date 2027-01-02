import { AGENSTRA_EVENTS, type AgenstraEventsApi } from '@agenstra/notifications-api';
import {
  ChatSessionResponseDto,
  CreateChatSessionDto,
  UpdateChatSessionDto,
} from '@forepath/agenstra/backend/feature-agent-manager';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { AgentManagerClient } from '../clients/agent-manager.client';
import type { ChatSessionEventType } from '../notifications/chat/chat-events.types';
import { toChatSessionEvent } from '../notifications/chat/chat-events.utils';
import type { RelativeAgentManagerCall } from '../types/agent-manager-call.types';

export type ChatSessionMessageResponse = {
  id: string;
  actor: string;
  message: string;
  filtered: boolean;
  createdAt: Date;
  updatedAt: Date;
};

/**
 * Service for proxying agent chat session requests to client endpoints.
 * Handles authentication (API key or OIDC client credentials token) and forwards chat session requests to the client's agent-manager service.
 */
@Injectable()
export class ClientAgentChatsProxyService {
  private readonly logger = new Logger(ClientAgentChatsProxyService.name);

  constructor(
    private readonly manager: AgentManagerClient,
    @Inject(AGENSTRA_EVENTS) private readonly notificationPublisher: AgenstraEventsApi<ChatSessionEventType>,
  ) {}

  private async makeRequest<T>(
    clientId: string,
    agentId: string,
    { url = '', ...call }: RelativeAgentManagerCall,
  ): Promise<T> {
    return await this.manager.request<T>(
      clientId,
      { ...call, path: `/agents/${agentId}/chats${url}` },
      { logger: this.logger, announce: { subject: 'chat session request', agentId } },
    );
  }

  /**
   * List chat sessions for an agent with pagination.
   */
  async list(clientId: string, agentId: string, limit = 50, offset = 0): Promise<ChatSessionResponseDto[]> {
    return await this.makeRequest<ChatSessionResponseDto[]>(clientId, agentId, {
      method: 'GET',
      params: { limit, offset },
    });
  }

  /**
   * Get count of chat sessions for an agent.
   */
  async count(clientId: string, agentId: string): Promise<{ count: number }> {
    return await this.makeRequest<{ count: number }>(clientId, agentId, {
      method: 'GET',
      url: '/count',
    });
  }

  /**
   * Create a new user chat session for an agent.
   */
  async create(clientId: string, agentId: string, createDto: CreateChatSessionDto): Promise<ChatSessionResponseDto> {
    const created = await this.makeRequest<ChatSessionResponseDto>(clientId, agentId, {
      method: 'POST',
      data: createDto,
    });

    this.notificationPublisher.publish('chat_session.created', toChatSessionEvent(clientId, created));

    return created;
  }

  /**
   * Get a chat session by ID.
   */
  async get(clientId: string, agentId: string, chatId: string): Promise<ChatSessionResponseDto> {
    return await this.makeRequest<ChatSessionResponseDto>(clientId, agentId, {
      method: 'GET',
      url: `/${chatId}`,
    });
  }

  /**
   * Update a chat session title.
   */
  async update(
    clientId: string,
    agentId: string,
    chatId: string,
    updateDto: UpdateChatSessionDto,
  ): Promise<ChatSessionResponseDto> {
    const updated = await this.makeRequest<ChatSessionResponseDto>(clientId, agentId, {
      method: 'PUT',
      url: `/${chatId}`,
      data: updateDto,
    });

    this.notificationPublisher.publish('chat_session.updated', toChatSessionEvent(clientId, updated));

    return updated;
  }

  /**
   * Delete a chat session by ID.
   */
  async delete(clientId: string, agentId: string, chatId: string): Promise<void> {
    await this.makeRequest<void>(clientId, agentId, {
      method: 'DELETE',
      url: `/${chatId}`,
    });

    this.notificationPublisher.publish(
      'chat_session.deleted',
      toChatSessionEvent(clientId, {
        id: chatId,
        agentId,
      }),
    );
  }

  /**
   * List messages for a chat session with pagination.
   */
  async listMessages(
    clientId: string,
    agentId: string,
    chatId: string,
    limit = 50,
    offset = 0,
  ): Promise<ChatSessionMessageResponse[]> {
    return await this.makeRequest<ChatSessionMessageResponse[]>(clientId, agentId, {
      method: 'GET',
      url: `/${chatId}/messages`,
      params: { limit, offset },
    });
  }
}
