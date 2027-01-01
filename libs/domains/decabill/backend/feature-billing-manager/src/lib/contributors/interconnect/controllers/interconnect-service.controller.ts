import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/identity/backend';
import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import type { InterconnectActionResultDto, InterconnectServiceOverviewDto } from '../dto/interconnect.dto';
import type { InterconnectAccessOptions } from '../services/interconnect-access.service';
import { InterconnectServiceOverviewService } from '../services/interconnect-service-overview.service';

import { INTERCONNECT_WRITE_THROTTLE } from './interconnect.controller';

/** The "Interconnect" tab of the caller's own service (`interconnect:read`; refresh / retry `interconnect:write`). */
@SignedIn()
@Controller('subscriptions/:subscriptionId/items/:itemId/interconnect')
export class InterconnectServiceController {
  constructor(private readonly overview: InterconnectServiceOverviewService) {}

  /** Tooling, Network Manager readiness, memberships, links with health and sync status (cached). */
  @RequireScopes('interconnect:read')
  @Get()
  async getOverview(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectServiceOverviewDto> {
    return await this.overview.getOverview(subscriptionId, itemId, customerOptions(req));
  }

  /** Collects the link health of the server now. */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectServiceOverviewDto> {
    return await this.overview.refresh(subscriptionId, itemId, customerOptions(req));
  }

  /** Installs the tooling again after a failure, else re-applies the server's mesh (background). */
  @RequireScopes('interconnect:write')
  @Throttle(INTERCONNECT_WRITE_THROTTLE)
  @Post('retry')
  @HttpCode(HttpStatus.ACCEPTED)
  async retry(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InterconnectActionResultDto> {
    return await this.overview.retry(subscriptionId, itemId, customerOptions(req));
  }
}

function customerOptions(req?: RequestWithUser): InterconnectAccessOptions {
  const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

  if (!userInfo.userId) {
    throw new BadRequestException('User not authenticated');
  }

  return { userId: userInfo.userId, actorUserId: userInfo.userId };
}
