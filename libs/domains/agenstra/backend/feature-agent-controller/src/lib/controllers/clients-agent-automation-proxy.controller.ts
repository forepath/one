import { WORKSPACES, type WorkspacesApi } from '@agenstra/workspaces-api';
import {
  RunVerifierCommandsDto,
  RunVerifierCommandsResponseDto,
} from '@forepath/agenstra/backend/feature-agent-manager';
import {
  ClientUsersRepository,
  ensureClientAccess,
  type RequestWithUser,
  RequireScopes,
  SignedIn,
} from '@forepath/identity/backend';
import { Inject, Body, Controller, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';

import { ClientAgentVcsProxyService } from '../services/client-agent-vcs-proxy.service';

/**
 * Proxies ticket-automation verification HTTP calls to the client's agent-manager.
 */
@SignedIn()
@Controller('clients/:clientId/agents/:agentId/automation')
export class ClientsAgentAutomationProxyController {
  constructor(
    private readonly clientAgentVcsProxyService: ClientAgentVcsProxyService,
    @Inject(WORKSPACES) private readonly clientsRepository: WorkspacesApi,
    private readonly clientUsersRepository: ClientUsersRepository,
  ) {}

  @Post('verify-commands')
  @RequireScopes('agent_vcs:write')
  async verifyCommands(
    @Param('clientId', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Body() body: RunVerifierCommandsDto,
    @Req() req?: RequestWithUser,
  ): Promise<RunVerifierCommandsResponseDto> {
    await ensureClientAccess(this.clientsRepository, this.clientUsersRepository, clientId, req);

    return await this.clientAgentVcsProxyService.runVerifierCommands(clientId, agentId, body);
  }
}
