import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
import { Controller, Get, HttpCode, HttpStatus, Param, Post, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { INTERCONNECT_WRITE_THROTTLE, uuidPipe } from '../constants/interconnect-routes.constants';
import type { InterconnectActionResultDto, InterconnectServiceOverviewDto } from '../dto/interconnect-services.dto';
import { InterconnectServiceOverviewService } from '../services/interconnect-service-overview.service';
import { customerActor } from '../utils/interconnect-actors.utils';

/** The "Interconnect" tab of the caller's own service (`interconnect:read`; refresh / retry `interconnect:write`). */
@SignedIn()
@Controller('subscriptions/:subscriptionId/items/:itemId/interconnect')
export class InterconnectServiceController {
  constructor(private readonly overview: InterconnectServiceOverviewService) {}

  /** Tooling, Network Manager readiness, memberships, links with health and sync status (cached). */
  @RequireScopes('interconnect:read')
  @Get()
  async getOverview(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectServiceOverviewDto> {
    return await this.overview.getOverview(subscriptionId, itemId, customerActor(req));
  }

  /** Collects the link health of the server now. */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectServiceOverviewDto> {
    return await this.overview.refresh(subscriptionId, itemId, customerActor(req));
  }

  /** Installs the tooling again after a failure, else re-applies the server's mesh (background). */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Post('retry')
  @HttpCode(HttpStatus.ACCEPTED)
  async retry(
    @Param('subscriptionId', uuidPipe) subscriptionId: string,
    @Param('itemId', uuidPipe) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectActionResultDto> {
    return await this.overview.retry(subscriptionId, itemId, customerActor(req));
  }
}
