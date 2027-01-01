import {
  ensureAdmin,
  getAuthenticatedUserFromRequest,
  getUserFromRequest,
  type RequestWithUser,
} from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn, UserRole, UsersRoles } from '@forepath/identity/backend';
import { BadRequestException, Controller, Get, Param, ParseUUIDPipe, Query, Req } from '@nestjs/common';

import { ServiceMetricsService } from './service-metrics.service';
import type { MetricRange, ServiceMetricsResponse } from './service-metrics.types';
import { isMetricRange } from './service-metrics.utils';

const uuid = new ParseUUIDPipe({ version: '4' });

function parseRange(raw: string | undefined): MetricRange {
  const value = raw?.trim() || '24h';

  if (!isMetricRange(value)) {
    throw new BadRequestException('range must be one of 1h, 24h, 7d, 30d');
  }

  return value;
}

/** Standard metric charts of a service (provider + add-ons) for its owner. */
@SignedIn()
@Controller('subscriptions/:subscriptionId/items/:itemId/metrics')
export class ServiceMetricsController {
  constructor(private readonly metrics: ServiceMetricsService) {}

  @RequireScopes('subscriptions:read')
  @Get()
  async getMetrics(
    @Param('subscriptionId', uuid) subscriptionId: string,
    @Param('itemId', uuid) itemId: string,
    @Query('range') range: string | undefined,
    @Req() req: RequestWithUser,
  ): Promise<ServiceMetricsResponse> {
    const user = getAuthenticatedUserFromRequest(req);

    return await this.metrics.getMetrics(subscriptionId, itemId, { userId: user.userId }, parseRange(range));
  }
}

/** Standard metric charts of any service of the tenant (admins and managers). */
@Controller('admin/billing/subscriptions/:subscriptionId/items/:itemId/metrics')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminServiceMetricsController {
  constructor(private readonly metrics: ServiceMetricsService) {}

  @RequireScopes('subscriptions:admin')
  @Get()
  async getMetrics(
    @Param('subscriptionId', uuid) subscriptionId: string,
    @Param('itemId', uuid) itemId: string,
    @Query('range') range: string | undefined,
    @Req() req: RequestWithUser,
  ): Promise<ServiceMetricsResponse> {
    ensureAdmin(getUserFromRequest(req ?? ({} as RequestWithUser)));

    return await this.metrics.getMetrics(subscriptionId, itemId, { asAdmin: true }, parseRange(range));
  }
}
