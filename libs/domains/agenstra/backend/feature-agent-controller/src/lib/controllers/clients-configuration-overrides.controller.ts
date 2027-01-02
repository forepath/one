import { WORKSPACES, type WorkspacesApi } from '@agenstra/workspaces-api';
import {
  UpsertWorkspaceConfigurationOverrideDto,
  WorkspaceConfigurationSettingResponseDto,
} from '@forepath/agenstra/backend/feature-agent-manager';
import {
  ClientUsersRepository,
  ensureWorkspaceManagementAccess,
  getUserFromRequest,
  type RequestWithUser,
  RequireScopes,
  SignedIn,
} from '@forepath/identity/backend';
import {
  Inject,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Put,
  Req,
} from '@nestjs/common';

import { ClientWorkspaceConfigurationOverridesProxyService } from '../services/client-workspace-configuration-overrides-proxy.service';

@SignedIn()
@Controller('clients/:id/configuration-overrides')
export class ClientsConfigurationOverridesController {
  constructor(
    private readonly proxyService: ClientWorkspaceConfigurationOverridesProxyService,
    @Inject(WORKSPACES) private readonly clientsRepository: WorkspacesApi,
    private readonly clientUsersRepository: ClientUsersRepository,
  ) {}

  @Get()
  @RequireScopes('clients:read')
  async getConfigurationOverrides(
    @Param('id', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Req() req?: RequestWithUser,
  ): Promise<WorkspaceConfigurationSettingResponseDto[]> {
    await ensureWorkspaceManagementAccess(this.clientsRepository, this.clientUsersRepository, clientId, req);

    return await this.proxyService.getConfigurationOverrides(clientId);
  }

  @Put(':settingKey')
  @RequireScopes('clients:write')
  async upsertConfigurationOverride(
    @Param('id', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Param('settingKey') settingKey: string,
    @Body() dto: UpsertWorkspaceConfigurationOverrideDto,
    @Req() req?: RequestWithUser,
  ): Promise<WorkspaceConfigurationSettingResponseDto> {
    await ensureWorkspaceManagementAccess(this.clientsRepository, this.clientUsersRepository, clientId, req);

    return await this.proxyService.upsertConfigurationOverride(
      clientId,
      settingKey,
      dto,
      getUserFromRequest(req || ({} as RequestWithUser)).userId ?? null,
    );
  }

  @Delete(':settingKey')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScopes('clients:write')
  async deleteConfigurationOverride(
    @Param('id', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Param('settingKey') settingKey: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await ensureWorkspaceManagementAccess(this.clientsRepository, this.clientUsersRepository, clientId, req);
    await this.proxyService.deleteConfigurationOverride(
      clientId,
      settingKey,
      getUserFromRequest(req || ({} as RequestWithUser)).userId ?? null,
    );
  }
}
