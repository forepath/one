import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/identity/backend';
import {
  getTenantIdOrDefault,
  InAppNotificationStoreService,
  type InAppNotificationPage,
} from '@forepath/shared/backend';
import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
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

import { ListInAppNotificationsQueryDto, MarkInAppNotificationsReadDto } from './billing-in-app-notifications.dto';

/** Changes of the own history per client (address) and minute (bulk operations exist for larger batches). */
export const IN_APP_NOTIFICATIONS_WRITE_THROTTLE = { default: { limit: 120, ttl: 60_000 } };

/**
 * The signed-in user's stored notifications (server events of the last 30 days, at most 500): list, mark read,
 * remove, clear. Every account has its own history (customers included); read / remove / clear sync live to all the
 * user's open consoles. Personal access tokens need `notifications:read` / `notifications:write`; the static
 * credential has no account and gets 403.
 */
@SignedIn()
@Controller('in-app-notifications')
@RequireScopes('notifications:write')
export class BillingInAppNotificationsController {
  constructor(private readonly store: InAppNotificationStoreService) {}

  @Get()
  @RequireScopes('notifications:read')
  async list(
    @Query() query: ListInAppNotificationsQueryDto,
    @Req() req?: RequestWithUser,
  ): Promise<InAppNotificationPage> {
    return await this.store.list(getTenantIdOrDefault(), requireAccountUserId(req), {
      limit: query.limit,
      before: query.before ?? null,
    });
  }

  @Post('read')
  @Throttle(IN_APP_NOTIFICATIONS_WRITE_THROTTLE)
  @HttpCode(HttpStatus.NO_CONTENT)
  async markRead(@Body() dto: MarkInAppNotificationsReadDto, @Req() req?: RequestWithUser): Promise<void> {
    const userId = requireAccountUserId(req);

    await this.store.markRead(
      getTenantIdOrDefault(),
      userId,
      dto.all === true ? { all: true } : { ids: dto.ids ?? [] },
    );
  }

  @Delete(':id')
  @Throttle(IN_APP_NOTIFICATIONS_WRITE_THROTTLE)
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', new ParseUUIDPipe()) id: string, @Req() req?: RequestWithUser): Promise<void> {
    const userId = requireAccountUserId(req);

    await this.store.remove(getTenantIdOrDefault(), userId, [id]);
  }

  @Delete()
  @Throttle(IN_APP_NOTIFICATIONS_WRITE_THROTTLE)
  @HttpCode(HttpStatus.NO_CONTENT)
  async clear(@Req() req?: RequestWithUser): Promise<void> {
    const userId = requireAccountUserId(req);

    await this.store.clear(getTenantIdOrDefault(), userId);
  }
}

/** The calling account; the static credential (no account) is rejected. */
function requireAccountUserId(req?: RequestWithUser): string {
  const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

  if (userInfo.isApiKeyAuth || !userInfo.userId) {
    throw new ForbiddenException('Notifications are available to signed-in accounts only');
  }

  return userInfo.userId;
}
