import { WORKSPACE_ACCESS, type WorkspaceAccessApi } from '@forepath/agenstra/backend/util-contributor-host';
import { RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Put, Req } from '@nestjs/common';

import {
  OpencodeAgentsListResponseDto,
  OpencodeCommandsListResponseDto,
  OpencodeConfigResponseDto,
  UpsertOpencodeConfigDto,
} from '../dto/opencode-config.dto';
import { OpencodeConfigEditorService } from '../services/opencode-config-editor.service';
import { OpencodeManagerClientService } from '../services/opencode-manager-client.service';

@SignedIn()
@Controller('clients/:id')
export class ClientOpencodeConfigController {
  constructor(
    private readonly editor: OpencodeConfigEditorService,
    private readonly managerClient: OpencodeManagerClientService,
    @Inject(WORKSPACE_ACCESS) private readonly access: WorkspaceAccessApi,
  ) {}

  @Get('opencode/config')
  @RequireScopes('clients:read')
  async getWorkspace(
    @Param('id', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Req() req?: object,
  ): Promise<OpencodeConfigResponseDto> {
    await this.access.ensureManagementAccess(clientId, req);

    return await this.editor.getWorkspace(clientId);
  }

  @Put('opencode/config')
  @RequireScopes('clients:write')
  async putWorkspace(
    @Param('id', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Body() dto: UpsertOpencodeConfigDto,
    @Req() req?: object,
  ): Promise<OpencodeConfigResponseDto> {
    await this.access.ensureManagementAccess(clientId, req);

    return await this.editor.putWorkspace(clientId, dto, this.access.findUserId(req));
  }

  @Get('agents/:agentId/opencode/config')
  @RequireScopes('clients:read')
  async getAgent(
    @Param('id', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Req() req?: object,
  ): Promise<OpencodeConfigResponseDto> {
    await this.access.ensureManagementAccess(clientId, req);

    return await this.editor.getEnvironment(clientId, agentId);
  }

  @Put('agents/:agentId/opencode/config')
  @RequireScopes('clients:write')
  async putAgent(
    @Param('id', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Body() dto: UpsertOpencodeConfigDto,
    @Req() req?: object,
  ): Promise<OpencodeConfigResponseDto> {
    await this.access.ensureManagementAccess(clientId, req);

    return await this.editor.putEnvironment(clientId, agentId, dto, this.access.findUserId(req));
  }

  @Get('agents/:agentId/opencode/config/agents')
  @RequireScopes('clients:read')
  async listAgentAgents(
    @Param('id', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Req() req?: object,
  ): Promise<OpencodeAgentsListResponseDto> {
    await this.access.ensureManagementAccess(clientId, req);

    return await this.managerClient.listAgents(clientId, agentId);
  }

  @Get('agents/:agentId/opencode/config/commands')
  @RequireScopes('clients:read')
  async listAgentCommands(
    @Param('id', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Req() req?: object,
  ): Promise<OpencodeCommandsListResponseDto> {
    await this.access.ensureManagementAccess(clientId, req);

    return await this.managerClient.listCommands(clientId, agentId);
  }
}
