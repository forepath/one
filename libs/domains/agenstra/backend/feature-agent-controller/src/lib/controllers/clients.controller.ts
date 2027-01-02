import {
  checkClientAccess,
  ClientUsersRepository,
  ensureWorkspaceManagementAccess,
  getUserFromRequest,
  type RequestWithUser,
  RequireScopes,
  SignedIn,
} from '@forepath/identity/backend';
import { boundedPageLimit, boundedPageOffset } from '@forepath/shared/backend/util-security';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';

import { ClientPingResponseDto } from '../dto/client-ping-response.dto';
import { ClientResponseDto } from '../dto/client-response.dto';
import { CreateClientResponseDto } from '../dto/create-client-response.dto';
import { CreateClientDto } from '../dto/create-client.dto';
import { UpdateClientDto } from '../dto/update-client.dto';
import { ClientsRepository } from '../repositories/clients.repository';
import { ClientAgentProxyService } from '../services/client-agent-proxy.service';
import { ClientsService } from '../services/clients.service';
import { ProvisioningService } from '../services/provisioning.service';

/** The workspaces themselves. */
@SignedIn()
@Controller('clients')
export class ClientsController {
  constructor(
    private readonly clientsService: ClientsService,
    private readonly clientAgentProxyService: ClientAgentProxyService,
    private readonly provisioningService: ProvisioningService,
    private readonly clientsRepository: ClientsRepository,
    private readonly clientUsersRepository: ClientUsersRepository,
  ) {}

  /**
   * Get all clients with pagination.
   * Only returns clients the user has access to.
   * @param limit - Maximum number of clients to return (default: 10)
   * @param offset - Number of clients to skip (default: 0)
   * @param req - The request object
   * @returns Array of client response DTOs
   */
  @Get()
  @RequireScopes('clients:read')
  async getClients(
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Query('search') search?: string,
    @Req() req?: RequestWithUser,
  ): Promise<ClientResponseDto[]> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    return await this.clientsService.findAll(
      boundedPageLimit(limit, 10),
      boundedPageOffset(offset),
      userInfo.userId,
      userInfo.userRole,
      userInfo.isApiKeyAuth,
      { amr: userInfo.amr, search },
    );
  }

  /**
   * Create a new client.
   * An API key will be generated (if API_KEY authentication type) and returned in the response.
   * The user_id will be set to the logged-in user (or null for api-key mode).
   * @param createClientDto - Data transfer object for creating a client
   * @param req - The request object
   * @returns The created client response DTO with generated API key (if applicable)
   */
  @Post()
  @RequireScopes('clients:write')
  async createClient(
    @Body() createClientDto: CreateClientDto,
    @Req() req?: RequestWithUser,
  ): Promise<CreateClientResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    return await this.clientsService.create(createClientDto, userInfo.userId, userInfo.userRole, userInfo.isApiKeyAuth);
  }

  /**
   * Lightweight reachability check of the workspace's agent-manager (health endpoint, short timeout).
   * Lets the console flag unreachable workspaces in the list without loading their environments.
   * @param id - The UUID of the client
   * @param req - The request object
   * @returns Whether the workspace is reachable (and why not)
   */
  @Get(':id/ping')
  @RequireScopes('clients:read')
  async pingClient(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req?: RequestWithUser,
  ): Promise<ClientPingResponseDto> {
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

    return await this.clientAgentProxyService.pingClient(id);
  }

  /**
   * Get a single client by ID.
   * Only accessible if the user has access to the client.
   * @param id - The UUID of the client
   * @param req - The request object
   * @returns The client response DTO
   */
  @Get(':id')
  @RequireScopes('clients:read')
  async getClient(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req?: RequestWithUser,
  ): Promise<ClientResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    return await this.clientsService.findOne(id, userInfo.userId, userInfo.userRole, userInfo.isApiKeyAuth, {
      amr: userInfo.amr,
    });
  }

  /**
   * Update an existing client.
   * Only accessible if the user has access to the client.
   * @param id - The UUID of the client to update
   * @param updateClientDto - Data transfer object for updating a client
   * @param req - The request object
   * @returns The updated client response DTO
   */
  @Post(':id')
  @RequireScopes('clients:write')
  async updateClient(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() updateClientDto: UpdateClientDto,
    @Req() req?: RequestWithUser,
  ): Promise<ClientResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    return await this.clientsService.update(
      id,
      updateClientDto,
      userInfo.userId,
      userInfo.userRole,
      userInfo.isApiKeyAuth,
      { amr: userInfo.amr },
    );
  }

  /**
   * Delete a client by ID.
   * Only accessible if the user has access to the client.
   * If the client has a provisioning reference, the provisioned server will also be deleted.
   * @param id - The UUID of the client to delete
   * @param req - The request object
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScopes('clients:write')
  async deleteClient(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await ensureWorkspaceManagementAccess(this.clientsRepository, this.clientUsersRepository, id, req);
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    // Check if client has provisioning - if so, delete the server from the provider
    try {
      await this.provisioningService.deleteProvisionedServer(id);

      // deleteProvisionedServer already deletes the client, so we're done
      return;
    } catch (error) {
      // If no provisioning reference exists, continue with regular client deletion
      // BadRequestException with "No provisioning reference" means no provisioning - that's fine
      if (
        error instanceof BadRequestException &&
        (error.message.includes('No provisioning reference') || error.message.includes('provisioning reference'))
      ) {
        await this.clientsService.remove(id, userInfo.userId, userInfo.userRole, userInfo.isApiKeyAuth);

        return;
      }

      // Re-throw other errors
      throw error;
    }
  }
}
