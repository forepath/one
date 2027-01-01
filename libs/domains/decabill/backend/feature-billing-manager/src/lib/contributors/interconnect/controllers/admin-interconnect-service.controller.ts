import { ensureAdmin, getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import { Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';

import type { InterconnectActionResultDto, InterconnectServiceOverviewDto } from '../dto/interconnect.dto';
import type { InterconnectAccessOptions } from '../services/interconnect-access.service';
import { InterconnectServiceOverviewService } from '../services/interconnect-service-overview.service';

/** The "Interconnect" tab of every service for admins and managers (`interconnect:admin`). */
@Controller('admin/billing/subscriptions/:subscriptionId/items/:itemId/interconnect')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminInterconnectServiceController {
  constructor(private readonly overview: InterconnectServiceOverviewService) {}

  /** Tooling, Network Manager readiness, memberships, links with health and sync status (cached). */
  @Get()
  @RequireScopes('interconnect:admin')
  async getOverview(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectServiceOverviewDto> {
    return await this.overview.getOverview(subscriptionId, itemId, adminOptions(req));
  }

  /** Collects the link health of the server now. */
  @Post('refresh')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectServiceOverviewDto> {
    return await this.overview.refresh(subscriptionId, itemId, adminOptions(req));
  }

  /** Installs the tooling again after a failure, else re-applies the server's mesh (background). */
  @Post('retry')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.ACCEPTED)
  async retry(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectActionResultDto> {
    return await this.overview.retry(subscriptionId, itemId, adminOptions(req));
  }
}

function adminOptions(req?: RequestWithUser): InterconnectAccessOptions {
  const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

  ensureAdmin(userInfo);

  return { asAdmin: true, ...(userInfo.userId ? { actorUserId: userInfo.userId } : {}) };
}
