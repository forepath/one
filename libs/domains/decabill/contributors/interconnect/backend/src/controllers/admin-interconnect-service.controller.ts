import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/shared/backend/util-access';
import { Controller, Get, HttpCode, HttpStatus, Param, Post, Req } from '@nestjs/common';

import { uuidPipe } from '../constants/interconnect-routes.constants';
import type { InterconnectActionResultDto, InterconnectServiceOverviewDto } from '../dto/interconnect-services.dto';
import { InterconnectServiceOverviewService } from '../services/interconnect-service-overview.service';
import { adminActor } from '../utils/interconnect-actors.utils';

/** The "Interconnect" tab of every service for admins and managers (`interconnect:admin`). */
@Controller('admin/billing/subscriptions/:subscriptionId/items/:itemId/interconnect')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminInterconnectServiceController {
  constructor(private readonly overview: InterconnectServiceOverviewService) {}

  /** Tooling, Network Manager readiness, memberships, links with health and sync status (cached). */
  @Get()
  @RequireScopes('interconnect:admin')
  async getOverview(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectServiceOverviewDto> {
    return await this.overview.getOverview(subscriptionId, itemId, adminActor(req));
  }

  /** Collects the link health of the server now. */
  @Post('refresh')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectServiceOverviewDto> {
    return await this.overview.refresh(subscriptionId, itemId, adminActor(req));
  }

  /** Installs the tooling again after a failure, else re-applies the server's mesh (background). */
  @Post('retry')
  @RequireScopes('interconnect:admin')
  @HttpCode(HttpStatus.ACCEPTED)
  async retry(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectActionResultDto> {
    return await this.overview.retry(subscriptionId, itemId, adminActor(req));
  }
}
