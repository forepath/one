import { WORKSPACES, type WorkspacesApi } from '@agenstra/workspaces-api';
import {
  ChatSessionResponseDto,
  CreateChatSessionDto,
  UpdateChatSessionDto,
} from '@forepath/agenstra/backend/feature-agent-manager';
import {
  ClientUsersRepository,
  ensureClientAccess,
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

import { ChatSessionMessageResponse, ClientAgentChatsProxyService } from '../services/client-agent-chats-proxy.service';

/** Chats with an agent. */
@SignedIn()
@Controller('clients')
export class ClientAgentChatsController {
  constructor(
    private readonly clientAgentChatsProxyService: ClientAgentChatsProxyService,
    @Inject(WORKSPACES) private readonly clientsRepository: WorkspacesApi,
    private readonly clientUsersRepository: ClientUsersRepository,
  ) {}

  /**
   * List chat sessions for an agent with pagination (proxied).
   * Only accessible if the user has access to the client.
   */
  @Get(':id/agents/:agentId/chats')
  @RequireScopes('agent_chats:read')
  async listClientAgentChatSessions(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Req() req?: RequestWithUser,
  ): Promise<ChatSessionResponseDto[]> {
    await ensureClientAccess(this.clientsRepository, this.clientUsersRepository, id, req);

    return await this.clientAgentChatsProxyService.list(
      id,
      agentId,
      boundedPageLimit(limit, 50),
      boundedPageOffset(offset),
    );
  }

  /**
   * Get count of chat sessions for an agent (proxied).
   * Only accessible if the user has access to the client.
   */
  @Get(':id/agents/:agentId/chats/count')
  @RequireScopes('agent_chats:read')
  async countClientAgentChatSessions(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Req() req?: RequestWithUser,
  ): Promise<{ count: number }> {
    await ensureClientAccess(this.clientsRepository, this.clientUsersRepository, id, req);

    return await this.clientAgentChatsProxyService.count(id, agentId);
  }

  /**
   * Create a new chat session for an agent (proxied).
   * Only accessible if the user has access to the client.
   */
  @Post(':id/agents/:agentId/chats')
  @HttpCode(HttpStatus.CREATED)
  @RequireScopes('agent_chats:write')
  async createClientAgentChatSession(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Body() createDto: CreateChatSessionDto,
    @Req() req?: RequestWithUser,
  ): Promise<ChatSessionResponseDto> {
    await ensureClientAccess(this.clientsRepository, this.clientUsersRepository, id, req);

    // Handoff chats are opened by the platform only (AgentHandoffsService); users create regular chats.
    return await this.clientAgentChatsProxyService.create(id, agentId, { title: createDto?.title });
  }

  /**
   * Get a chat session by ID (proxied).
   * Only accessible if the user has access to the client.
   */
  @Get(':id/agents/:agentId/chats/:chatId')
  @RequireScopes('agent_chats:read')
  async getClientAgentChatSession(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Param('chatId', new ParseUUIDPipe({ version: '4' })) chatId: string,
    @Req() req?: RequestWithUser,
  ): Promise<ChatSessionResponseDto> {
    await ensureClientAccess(this.clientsRepository, this.clientUsersRepository, id, req);

    return await this.clientAgentChatsProxyService.get(id, agentId, chatId);
  }

  /**
   * Update a chat session title (proxied).
   * Only accessible if the user has access to the client.
   */
  @Put(':id/agents/:agentId/chats/:chatId')
  @RequireScopes('agent_chats:write')
  async updateClientAgentChatSession(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Param('chatId', new ParseUUIDPipe({ version: '4' })) chatId: string,
    @Body() updateDto: UpdateChatSessionDto,
    @Req() req?: RequestWithUser,
  ): Promise<ChatSessionResponseDto> {
    await ensureClientAccess(this.clientsRepository, this.clientUsersRepository, id, req);

    return await this.clientAgentChatsProxyService.update(id, agentId, chatId, updateDto);
  }

  /**
   * Delete a chat session by ID (proxied).
   * Only accessible if the user has access to the client.
   */
  @Delete(':id/agents/:agentId/chats/:chatId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScopes('agent_chats:write')
  async deleteClientAgentChatSession(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Param('chatId', new ParseUUIDPipe({ version: '4' })) chatId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await ensureClientAccess(this.clientsRepository, this.clientUsersRepository, id, req);
    await this.clientAgentChatsProxyService.delete(id, agentId, chatId);
  }

  /**
   * List messages for a chat session (proxied).
   * Only accessible if the user has access to the client.
   */
  @Get(':id/agents/:agentId/chats/:chatId/messages')
  @RequireScopes('agent_chats:read')
  async listClientAgentChatSessionMessages(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Param('chatId', new ParseUUIDPipe({ version: '4' })) chatId: string,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Req() req?: RequestWithUser,
  ): Promise<ChatSessionMessageResponse[]> {
    await ensureClientAccess(this.clientsRepository, this.clientUsersRepository, id, req);

    return await this.clientAgentChatsProxyService.listMessages(
      id,
      agentId,
      chatId,
      boundedPageLimit(limit, 50),
      boundedPageOffset(offset),
    );
  }
}
