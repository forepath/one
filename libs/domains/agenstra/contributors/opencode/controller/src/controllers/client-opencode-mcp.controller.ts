import { WORKSPACE_ACCESS, type WorkspaceAccessApi } from '@forepath/agenstra/backend/util-contributor-host';
import { RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
import { Body, Controller, Delete, Get, Inject, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import type { Request } from 'express';

import {
  OpencodeMcpAuthCallbackDto,
  OpencodeMcpAuthStartResponseDto,
  OpencodeMcpServerStatusDto,
  OpencodeMcpStatusListResponseDto,
} from '../dto/opencode-config.dto';
import { McpSignInService } from '../services/mcp-sign-in.service';
import { OpencodeManagerClientService } from '../services/opencode-manager-client.service';

/** MCP servers of an environment: their state, and the sign-in to them. */
@SignedIn()
@Controller('clients/:id/agents/:agentId/opencode/mcp')
export class ClientOpencodeMcpController {
  constructor(
    private readonly managerClient: OpencodeManagerClientService,
    private readonly signIn: McpSignInService,
    @Inject(WORKSPACE_ACCESS) private readonly access: WorkspaceAccessApi,
  ) {}

  @Get()
  @RequireScopes('clients:read')
  async listAgentMcpStatuses(
    @Param('id', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Req() req?: object,
  ): Promise<OpencodeMcpStatusListResponseDto> {
    await this.access.ensureManagementAccess(clientId, req);

    return await this.managerClient.listMcpStatuses(clientId, agentId);
  }

  @Post(':name/auth')
  @RequireScopes('clients:write')
  async startAgentMcpAuth(
    @Param('id', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Param('name') name: string,
    @Req() req: Request,
  ): Promise<OpencodeMcpAuthStartResponseDto> {
    await this.access.ensureManagementAccess(clientId, req);

    return await this.signIn.start({ clientId, agentId, serverName: name }, req);
  }

  @Post(':name/auth/callback')
  @RequireScopes('clients:write')
  async completeAgentMcpAuth(
    @Param('id', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Param('name') name: string,
    @Body() dto: OpencodeMcpAuthCallbackDto,
    @Req() req?: object,
  ): Promise<OpencodeMcpServerStatusDto> {
    await this.access.ensureManagementAccess(clientId, req);

    const target = { clientId, agentId, serverName: name };

    return await this.signIn.completeWithPastedAnswer(target, dto, this.access.findUserId(req));
  }

  @Delete(':name/auth')
  @RequireScopes('clients:write')
  async removeAgentMcpAuth(
    @Param('id', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Param('name') name: string,
    @Req() req?: object,
  ): Promise<{ success: true }> {
    await this.access.ensureManagementAccess(clientId, req);

    return await this.signIn.remove({ clientId, agentId, serverName: name }, this.access.findUserId(req));
  }
}
