import type {
  ProviderLocation,
  ProvisionedWorkspace,
  ServerInformation,
  ServerProviderInfo,
  ServerType,
} from '@agenstra/provisioning-api';
import { WORKSPACE_ACCESS, type WorkspaceAccessApi } from '@agenstra/workspaces-api';
import { getUserFromRequest, RequireScopes, type RequestWithUser, SignedIn } from '@forepath/identity/backend';
import { Unprotected } from '@forepath/shared/backend/util-versions';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { PROVISIONING_THROTTLE } from '../constants/provisioning-limits.constants';
import { ProvisionServerDto } from '../dto/provision-server.dto';
import { ProvisionedServersService } from '../services/provisioned-servers.service';
import { ServerCatalogService } from '../services/server-catalog.service';
import { ServerProvisioningService } from '../services/server-provisioning.service';

/** Workspaces on servers that are ordered from a cloud provider. */
@SignedIn()
@Controller('clients')
export class ClientProvisioningController {
  constructor(
    private readonly catalog: ServerCatalogService,
    private readonly provisioning: ServerProvisioningService,
    private readonly servers: ProvisionedServersService,
    @Inject(WORKSPACE_ACCESS) private readonly access: WorkspaceAccessApi,
  ) {}

  @Get('provisioning/providers')
  @RequireScopes('clients:read')
  getProvisioningProviders(): ServerProviderInfo[] {
    return this.catalog.listProviders();
  }

  @Get('provisioning/providers/:providerType/server-types')
  @RequireScopes('clients:read')
  async getServerTypes(
    @Param('providerType') providerType: string,
    @Query('location') location?: string,
  ): Promise<ServerType[]> {
    if (location && !/^[a-z0-9][a-z0-9-]{0,62}$/i.test(location)) {
      throw new BadRequestException('location is invalid');
    }

    return await this.catalog.listServerTypes(providerType, location);
  }

  @Get('provisioning/providers/:providerType/locations')
  @RequireScopes('clients:read')
  async getLocations(@Param('providerType') providerType: string): Promise<ProviderLocation[]> {
    return await this.catalog.listLocations(providerType);
  }

  /** The workspace belongs to the user. With an API key it belongs to nobody. */
  @Post('provisioning/provision')
  @Throttle(PROVISIONING_THROTTLE)
  @Unprotected('Only creates a workspace')
  @RequireScopes('clients:write')
  async provisionServer(
    @Body() provisionServerDto: ProvisionServerDto,
    @Req() req?: RequestWithUser,
  ): Promise<ProvisionedWorkspace> {
    const { userId, userRole, isApiKeyAuth } = getUserFromRequest(req ?? ({} as RequestWithUser));

    return await this.provisioning.provision(provisionServerDto, { userId, userRole, isApiKeyAuth });
  }

  @Get(':id/provisioning/info')
  @RequireScopes('clients:read')
  async getServerInfo(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req?: RequestWithUser,
  ): Promise<ServerInformation> {
    await this.access.ensureReadAccess(id, req);

    return await this.servers.getInformation(id);
  }

  /** Also deletes the workspace, so it needs the same rights as `DELETE /clients/:id`. */
  @Delete(':id/provisioning')
  @Unprotected('Deletes a server, which nobody can edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScopes('clients:write')
  async deleteProvisionedServer(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.access.ensureManagementAccess(id, req);
    await this.servers.removeByWorkspace(id, this.access.getUserId(req));
  }
}
