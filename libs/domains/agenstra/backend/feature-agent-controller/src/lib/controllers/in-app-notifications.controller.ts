import { getUserFromRequest, type RequestWithUser, RequireScopes, SignedIn } from '@forepath/identity/backend';
import {
  INSTANCE_SCOPE_KEY,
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

import {
  ListInAppNotificationsQueryDto,
  MarkInAppNotificationsReadDto,
} from '../dto/in-app-notifications/in-app-notifications.dto';

/**
 * The signed-in user's own in-app notification history (stored server events: 30 days, at most 500). Console
 * sessions and personal access tokens with `notifications:read` / `notifications:write`; every signed-in user has a
 * history. The static credential (API key) has no user and is rejected. Read / remove / clear are pushed to all the
 * user's sockets (`notificationState`).
 */
@SignedIn()
@Controller('in-app-notifications')
export class InAppNotificationsController {
  constructor(private readonly store: InAppNotificationStoreService) {}

  @Get()
  @RequireScopes('notifications:read')
  async list(
    @Req() req: RequestWithUser,
    @Query() query: ListInAppNotificationsQueryDto,
  ): Promise<InAppNotificationPage> {
    return await this.store.list(INSTANCE_SCOPE_KEY, resolveNotificationUserId(req), {
      limit: query.limit,
      before: query.before ?? null,
    });
  }

  @Post('read')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScopes('notifications:write')
  async markRead(@Req() req: RequestWithUser, @Body() dto: MarkInAppNotificationsReadDto): Promise<void> {
    await this.store.markRead(INSTANCE_SCOPE_KEY, resolveNotificationUserId(req), {
      ids: dto.ids,
      all: dto.all === true,
    });
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScopes('notifications:write')
  async remove(@Req() req: RequestWithUser, @Param('id', new ParseUUIDPipe()) id: string): Promise<void> {
    await this.store.remove(INSTANCE_SCOPE_KEY, resolveNotificationUserId(req), [id]);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScopes('notifications:write')
  async clear(@Req() req: RequestWithUser): Promise<void> {
    await this.store.clear(INSTANCE_SCOPE_KEY, resolveNotificationUserId(req));
  }
}

/** The signed-in user (session or PAT); the static credential has no notification history. */
export function resolveNotificationUserId(req: RequestWithUser): string {
  const user = getUserFromRequest(req);

  if (user.isApiKeyAuth || !user.userId) {
    throw new ForbiddenException('Notifications are available to signed-in users only');
  }

  return user.userId;
}
