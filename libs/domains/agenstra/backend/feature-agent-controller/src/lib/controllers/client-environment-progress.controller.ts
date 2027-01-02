import { WORKSPACES, type WorkspacesApi } from '@agenstra/workspaces-api';
import { EnvironmentProgressDto } from '@forepath/agenstra/backend/feature-agent-manager';
import {
  checkClientAccess,
  ClientUsersRepository,
  getUserFromRequest,
  type RequestWithUser,
  RequireScopes,
  SignedIn,
} from '@forepath/identity/backend';
import { Inject, Controller, ForbiddenException, Get, Param, ParseUUIDPipe, Req } from '@nestjs/common';

import { ClientAgentProxyService } from '../services/client-agent-proxy.service';

/** What is being created or changed in the environments of a workspace right now. */
@SignedIn()
@Controller('clients')
export class ClientEnvironmentProgressController {
  constructor(
    private readonly clientAgentProxyService: ClientAgentProxyService,
    @Inject(WORKSPACES) private readonly clientsRepository: WorkspacesApi,
    private readonly clientUsersRepository: ClientUsersRepository,
  ) {}

  /**
   * Get active environment provisioning progress (create / update operations) for a client.
   * Declared before `:id/agents/:agentId` so `progress` is not parsed as an agent id.
   * @param id - The UUID of the client
   * @param req - The request object
   * @returns Running environment progress operations
   */
  @Get(':id/agents/progress')
  @RequireScopes('agents:read')
  async getClientEnvironmentProgress(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req?: RequestWithUser,
  ): Promise<EnvironmentProgressDto[]> {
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

    return await this.clientAgentProxyService.getClientEnvironmentProgress(id);
  }
}
