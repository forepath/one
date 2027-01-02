import { ensureAdmin, getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn, UserRole, UsersRoles } from '@forepath/identity/backend';
import {
  BadRequestException,
  Controller,
  DefaultValuePipe,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';

import type {
  NodeActionPageDto,
  NodeAgentActionQueuedResponseDto,
  NodeAgentDetailDto,
  NodeAgentInstallResponseDto,
  NodeAgentListResponseDto,
  NodeAgentProbeResponseDto,
  NodeAgentSummaryDto,
} from '../dto/node-agent.dto';
import type { NodeAgentStatus } from '../entities/node-agent.entity';
import { NodeAgentAdminService } from '../services/node-agent-admin.service';

const STATUSES: NodeAgentStatus[] = ['awaiting_enrollment', 'enrolled', 'revoked'];

/** Node agent of an own service: status and action history (no script output). */
@SignedIn()
@Controller('subscriptions/:subscriptionId/items/:itemId/node-agent')
export class NodeAgentController {
  constructor(private readonly nodeAgents: NodeAgentAdminService) {}

  @Get()
  @RequireScopes('nodes:read')
  async get(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NodeAgentDetailDto> {
    const user = getUserFromRequest(req ?? ({} as RequestWithUser));

    if (!user.userId) throw new BadRequestException('User not authenticated');

    return await this.nodeAgents.getDetail(subscriptionId, itemId, { userId: user.userId, asAdmin: false });
  }

  @Get('actions')
  @RequireScopes('nodes:read')
  async listActions(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('pageSize', new DefaultValuePipe(25), ParseIntPipe) pageSize: number,
    @Query('q') q: string | undefined,
    @Req() req?: RequestWithUser,
  ): Promise<NodeActionPageDto> {
    const user = getUserFromRequest(req ?? ({} as RequestWithUser));

    if (!user.userId) throw new BadRequestException('User not authenticated');

    return await this.nodeAgents.listActions(
      subscriptionId,
      itemId,
      { userId: user.userId, asAdmin: false },
      { page, pageSize, search: q },
    );
  }
}

/** Node agent administration. */
@Controller('admin/billing')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminNodeAgentsController {
  constructor(private readonly nodeAgents: NodeAgentAdminService) {}

  @Get('node-agents')
  @RequireScopes('nodes:admin')
  async list(
    @Query('status') status: string | undefined,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('pageSize', new DefaultValuePipe(25), ParseIntPipe) pageSize: number,
    @Req() req?: RequestWithUser,
  ): Promise<NodeAgentListResponseDto> {
    ensureAdmin(getUserFromRequest(req ?? ({} as RequestWithUser)));

    if (status !== undefined && !STATUSES.includes(status as NodeAgentStatus)) {
      throw new BadRequestException('Invalid status');
    }

    return await this.nodeAgents.list(status as NodeAgentStatus | undefined, page, pageSize);
  }

  @Get('subscriptions/:subscriptionId/items/:itemId/node-agent')
  @RequireScopes('nodes:admin')
  async get(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NodeAgentDetailDto> {
    ensureAdmin(getUserFromRequest(req ?? ({} as RequestWithUser)));

    return await this.nodeAgents.getDetail(subscriptionId, itemId, { asAdmin: true });
  }

  @Get('subscriptions/:subscriptionId/items/:itemId/node-agent/actions')
  @RequireScopes('nodes:admin')
  async listActions(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('pageSize', new DefaultValuePipe(25), ParseIntPipe) pageSize: number,
    @Query('q') q: string | undefined,
    @Req() req?: RequestWithUser,
  ): Promise<NodeActionPageDto> {
    ensureAdmin(getUserFromRequest(req ?? ({} as RequestWithUser)));

    return await this.nodeAgents.listActions(subscriptionId, itemId, { asAdmin: true }, { page, pageSize, search: q });
  }

  @Post('subscriptions/:subscriptionId/items/:itemId/node-agent/revoke')
  @HttpCode(200)
  @RequireScopes('nodes:admin')
  async revoke(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NodeAgentSummaryDto> {
    ensureAdmin(getUserFromRequest(req ?? ({} as RequestWithUser)));

    return await this.nodeAgents.revoke(subscriptionId, itemId);
  }

  @Post('subscriptions/:subscriptionId/items/:itemId/node-agent/install')
  @HttpCode(200)
  @RequireScopes('nodes:admin')
  async install(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NodeAgentInstallResponseDto> {
    ensureAdmin(getUserFromRequest(req ?? ({} as RequestWithUser)));

    return await this.nodeAgents.install(subscriptionId, itemId);
  }

  @Post('subscriptions/:subscriptionId/items/:itemId/node-agent/probe')
  @HttpCode(200)
  @RequireScopes('nodes:admin')
  async probe(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NodeAgentProbeResponseDto> {
    ensureAdmin(getUserFromRequest(req ?? ({} as RequestWithUser)));

    return await this.nodeAgents.probe(subscriptionId, itemId);
  }

  @Post('subscriptions/:subscriptionId/items/:itemId/node-agent/update')
  @HttpCode(200)
  @RequireScopes('nodes:admin')
  async update(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<NodeAgentActionQueuedResponseDto> {
    ensureAdmin(getUserFromRequest(req ?? ({} as RequestWithUser)));

    return await this.nodeAgents.update(subscriptionId, itemId);
  }
}
