import { WORKSPACES, type WorkspacesApi } from '@agenstra/workspaces-api';
import {
  checkClientAccess,
  ClientUsersRepository,
  getUserFromRequest,
  type RequestWithUser,
  RequireScopes,
  SignedIn,
} from '@forepath/identity/backend';
import {
  Inject,
  Body,
  Controller,
  ForbiddenException,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';

import { ClientAgentProxyService } from '../services/client-agent-proxy.service';

/** Answers of the user to what an agent asks during a chat. */
@SignedIn()
@Controller('clients')
export class ClientAgentRepliesController {
  constructor(
    private readonly clientAgentProxyService: ClientAgentProxyService,
    @Inject(WORKSPACES) private readonly clientsRepository: WorkspacesApi,
    private readonly clientUsersRepository: ClientUsersRepository,
  ) {}

  /**
   * Reply to a permission request for an agent (proxied to agent-manager).
   */
  @Post(':id/agents/:agentId/permissions/:permissionId/reply')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScopes('agents:write')
  async replyClientAgentPermission(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Param('permissionId') permissionId: string,
    @Body() body: { reply: 'once' | 'always' | 'reject'; sessionId?: string },
    @Req() req?: RequestWithUser,
  ): Promise<void> {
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

    await this.clientAgentProxyService.replyClientAgentPermission(id, agentId, permissionId, body);
  }

  /**
   * Reply to (or reject) a question for an agent (proxied to agent-manager).
   */
  @Post(':id/agents/:agentId/questions/:questionId/reply')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScopes('agents:write')
  async replyClientAgentQuestion(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Param('questionId') questionId: string,
    @Body() body: { answers?: string[]; reply?: 'reject'; sessionId?: string },
    @Req() req?: RequestWithUser,
  ): Promise<void> {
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

    await this.clientAgentProxyService.replyClientAgentQuestion(id, agentId, questionId, body);
  }
}
