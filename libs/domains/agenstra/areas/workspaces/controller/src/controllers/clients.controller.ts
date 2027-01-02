import { RequireScopes, type RequestWithUser, SignedIn } from '@forepath/identity/backend';
import { boundedPageLimit, boundedPageOffset } from '@forepath/shared/backend/util-security';
import { Protected } from '@forepath/shared/backend/util-versions';
import {
  Body,
  Controller,
  Delete,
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

import { WORKSPACE_ENTRY_VERSION } from '../constants/workspace-versions.constants';
import type { ClientPingResponseDto } from '../dto/client-ping-response.dto';
import type { ClientResponseDto } from '../dto/client-response.dto';
import type { CreateClientResponseDto } from '../dto/create-client-response.dto';
import { CreateClientDto } from '../dto/create-client.dto';
import { UpdateClientDto } from '../dto/update-client.dto';
import { WorkspaceAccessService } from '../services/workspace-access.service';
import { WorkspaceChangesService } from '../services/workspace-changes.service';
import { WorkspaceHostService } from '../services/workspace-host.service';
import { WorkspaceListService } from '../services/workspace-list.service';

/** The workspaces themselves. */
@SignedIn()
@Controller('clients')
export class ClientsController {
  constructor(
    private readonly workspaces: WorkspaceListService,
    private readonly changes: WorkspaceChangesService,
    private readonly access: WorkspaceAccessService,
    private readonly host: WorkspaceHostService,
  ) {}

  /** Only workspaces that the user may read. */
  @Get()
  @RequireScopes('clients:read')
  async getClients(
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Query('search') search?: string,
    @Req() req?: RequestWithUser,
  ): Promise<ClientResponseDto[]> {
    const page = { limit: boundedPageLimit(limit, 10), offset: boundedPageOffset(offset), search };

    return await this.workspaces.list(page, this.access.getCaller(req));
  }

  /** The answer contains the API key, which nobody can read afterwards. */
  @Post()
  @RequireScopes('clients:write')
  async createClient(
    @Body() createClientDto: CreateClientDto,
    @Req() req?: RequestWithUser,
  ): Promise<CreateClientResponseDto> {
    return await this.changes.create(createClientDto, this.access.getCaller(req));
  }

  /** Whether the agent manager answers. Lets the list mark workspaces without loading their environments. */
  @Get(':id/ping')
  @RequireScopes('clients:read')
  async pingClient(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req?: RequestWithUser,
  ): Promise<ClientPingResponseDto> {
    await this.access.ensureReadAccess(id, req);

    return await this.host.ping(id);
  }

  @Get(':id')
  @RequireScopes('clients:read')
  async getClient(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req?: RequestWithUser,
  ): Promise<ClientResponseDto> {
    return await this.workspaces.get(id, this.access.getCaller(req));
  }

  @Post(':id')
  @Protected(WORKSPACE_ENTRY_VERSION, {
    current: (workspaces: ClientsController, request) =>
      workspaces.getClient(String(request.params['id']), request as RequestWithUser),
  })
  @RequireScopes('clients:write')
  async updateClient(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() updateClientDto: UpdateClientDto,
    @Req() req?: RequestWithUser,
  ): Promise<ClientResponseDto> {
    return await this.changes.update(id, updateClientDto, this.access.getCaller(req));
  }

  /** Also deletes the server if the application has ordered it. */
  @Delete(':id')
  @Protected(WORKSPACE_ENTRY_VERSION, {
    current: (workspaces: ClientsController, request) =>
      workspaces.getClient(String(request.params['id']), request as RequestWithUser),
  })
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScopes('clients:write')
  async deleteClient(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.access.ensureManagementAccess(id, req);
    await this.changes.removeWithServer(id, this.access.getCaller(req));
  }
}
