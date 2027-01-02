import { WORKSPACES, type WorkspacesApi } from '@agenstra/workspaces-api';
import {
  ClientUsersRepository,
  ensureClientAccess,
  getUserFromRequest,
  type RequestWithUser,
  RequireScopes,
  SignedIn,
} from '@forepath/identity/backend';
import {
  Inject,
  Controller,
  ForbiddenException,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';

import { CreateClientVncSessionResponseDto } from '../dto/create-client-vnc-session-response.dto';
import { ClientAgentVncProxyService } from '../services/client-agent-vnc-proxy.service';

/** Access to the virtual desktop of an agent. */
@SignedIn()
@Controller('clients')
export class ClientAgentVncController {
  constructor(
    private readonly clientAgentVncProxyService: ClientAgentVncProxyService,
    @Inject(WORKSPACES) private readonly clientsRepository: WorkspacesApi,
    private readonly clientUsersRepository: ClientUsersRepository,
  ) {}

  /**
   * Mint a short-lived VNC desktop session ticket for an agent.
   */
  @Post(':id/agents/:agentId/vnc/sessions')
  @HttpCode(HttpStatus.CREATED)
  // PAT / app tokens additionally need the VNC websocket scope (the ticket only opens that socket).
  @RequireScopes('agent_vnc:write', 'websocket:vnc:write')
  async createClientAgentVncSession(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Req() req?: RequestWithUser,
  ): Promise<CreateClientVncSessionResponseDto> {
    await ensureClientAccess(this.clientsRepository, this.clientUsersRepository, id, req);

    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));
    const subject = userInfo.isApiKeyAuth ? 'api-key' : userInfo.userId;

    if (!subject) {
      throw new ForbiddenException('You do not have access to this client');
    }

    return await this.clientAgentVncProxyService.createSession(id, agentId, {
      subject,
      isApiKeyAuth: userInfo.isApiKeyAuth,
      userRole: userInfo.userRole,
      ...(userInfo.amr ? { amr: userInfo.amr } : {}),
    });
  }
}
