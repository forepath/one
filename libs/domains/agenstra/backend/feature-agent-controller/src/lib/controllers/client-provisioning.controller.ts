import { WORKSPACES, type WorkspacesApi } from '@agenstra/workspaces-api';
import {
  ClientUsersRepository,
  ensureClientAccess,
  ensureWorkspaceManagementAccess,
  getUserFromRequest,
  type RequestWithUser,
  RequireScopes,
  SignedIn,
} from '@forepath/identity/backend';
import {
  Inject,
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { PROVISIONING_THROTTLE } from '../constants/route-throttles.constants';
import { ProvisionServerDto } from '../dto/provision-server.dto';
import { ProvisionedServerResponseDto } from '../dto/provisioned-server-response.dto';
import { ProvisioningProviderFactory } from '../providers/provisioning-provider.factory';
import { ProvisioningService } from '../services/provisioning.service';

/** Workspaces on servers that are ordered from a cloud provider. */
@SignedIn()
@Controller('clients')
export class ClientProvisioningController {
  constructor(
    private readonly provisioningService: ProvisioningService,
    private readonly provisioningProviderFactory: ProvisioningProviderFactory,
    @Inject(WORKSPACES) private readonly clientsRepository: WorkspacesApi,
    private readonly clientUsersRepository: ClientUsersRepository,
  ) {}

  /**
   * Get all provisioning providers with configured credentials.
   * @returns Array of provider information
   */
  @Get('provisioning/providers')
  @RequireScopes('clients:read')
  async getProvisioningProviders(): Promise<Array<{ type: string; displayName: string }>> {
    return this.provisioningProviderFactory.getConfiguredProviders().map((provider) => ({
      type: provider.getType(),
      displayName: provider.getDisplayName(),
    }));
  }

  /**
   * Get available server types for a provisioning provider.
   * @param providerType - The provider type (e.g., 'hetzner')
   * @param location - Optional location: only types offered there, at its prices
   * @returns Array of server types with specifications and pricing
   */
  @Get('provisioning/providers/:providerType/server-types')
  @RequireScopes('clients:read')
  async getServerTypes(@Param('providerType') providerType: string, @Query('location') location?: string) {
    if (location && !/^[a-z0-9][a-z0-9-]{0,62}$/i.test(location)) {
      throw new BadRequestException('location is invalid');
    }

    if (!this.provisioningProviderFactory.isProviderConfigured(providerType)) {
      throw new BadRequestException(
        `Provider type '${providerType}' is not available. Available types: ${this.provisioningProviderFactory
          .getConfiguredProviders()
          .map((provider) => provider.getType())
          .join(', ')}`,
      );
    }

    const provider = this.provisioningProviderFactory.getProvider(providerType);

    return await provider.getServerTypes(location ? { location } : undefined);
  }

  /**
   * Get available geography options for a provisioning provider.
   * @param providerType - The provider type (e.g., 'hetzner')
   * @returns Array of locations/regions with human-readable labels
   */
  @Get('provisioning/providers/:providerType/locations')
  @RequireScopes('clients:read')
  async getLocations(@Param('providerType') providerType: string) {
    if (!this.provisioningProviderFactory.isProviderConfigured(providerType)) {
      throw new BadRequestException(
        `Provider type '${providerType}' is not available. Available types: ${this.provisioningProviderFactory
          .getConfiguredProviders()
          .map((provider) => provider.getType())
          .join(', ')}`,
      );
    }

    const provider = this.provisioningProviderFactory.getProvider(providerType);

    return await provider.getLocations();
  }

  /**
   * Provision a new server and create a client.
   * The user_id will be set to the logged-in user (or null for api-key mode).
   * @param provisionServerDto - Provisioning options
   * @param req - The request object
   * @returns Provisioned server response with client information
   */
  @Post('provisioning/provision')
  @Throttle(PROVISIONING_THROTTLE)
  @RequireScopes('clients:write')
  async provisionServer(
    @Body() provisionServerDto: ProvisionServerDto,
    @Req() req?: RequestWithUser,
  ): Promise<ProvisionedServerResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    return await this.provisioningService.provisionServer(
      provisionServerDto,
      userInfo.userId,
      userInfo.userRole,
      userInfo.isApiKeyAuth,
    );
  }

  /**
   * Get server information for a provisioned client.
   * Only accessible if the user has access to the client.
   * @param id - The UUID of the client
   * @param req - The request object
   * @returns Server information
   */
  @Get(':id/provisioning/info')
  @RequireScopes('clients:read')
  async getServerInfo(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string, @Req() req?: RequestWithUser) {
    await ensureClientAccess(this.clientsRepository, this.clientUsersRepository, id, req);

    return await this.provisioningService.getServerInfo(id);
  }

  /**
   * Delete a provisioned server and its associated client.
   * Only accessible to workspace managers (same permission as deleting the workspace).
   * @param id - The UUID of the client
   * @param req - The request object
   */
  @Delete(':id/provisioning')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScopes('clients:write')
  async deleteProvisionedServer(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    // Deleting the server also deletes the workspace: same permission as DELETE /clients/:id.
    await ensureWorkspaceManagementAccess(this.clientsRepository, this.clientUsersRepository, id, req);
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    await this.provisioningService.deleteProvisionedServer(id, userInfo.userId);
  }
}
