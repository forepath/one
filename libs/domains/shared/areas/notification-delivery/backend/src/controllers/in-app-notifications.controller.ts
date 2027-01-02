import type { InAppNotificationPage } from '@forepath/notification-delivery-api';
import { RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
import { Unprotected } from '@forepath/shared/backend/util-versions';
import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';

import { NOTIFICATION_DELIVERY_OPTIONS } from '../constants/notification-delivery.tokens';
import { ListInAppNotificationsQueryDto } from '../dto/list-in-app-notifications-query.dto';
import { MarkInAppNotificationsReadDto } from '../dto/mark-in-app-notifications-read.dto';
import { InAppNotificationStoreService } from '../services/in-app-notification-store.service';
import type { ResolvedDeliveryOptions } from '../types/notification-delivery-options.types';

/** The stored notices of the person who calls. Changes reach all their open consoles at once. */
@SignedIn()
@Controller('in-app-notifications')
export class InAppNotificationsController {
  constructor(
    private readonly store: InAppNotificationStoreService,
    @Inject(NOTIFICATION_DELIVERY_OPTIONS) private readonly options: ResolvedDeliveryOptions,
  ) {}

  @Get()
  @RequireScopes('notifications:read')
  async list(@Req() request: Request, @Query() query: ListInAppNotificationsQueryDto): Promise<InAppNotificationPage> {
    return await this.store.list(...this.ownerOf(request), { limit: query.limit, before: query.before ?? null });
  }

  @Post('read')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScopes('notifications:write')
  async markRead(@Req() request: Request, @Body() { ids, all }: MarkInAppNotificationsReadDto): Promise<void> {
    await this.store.markRead(...this.ownerOf(request), all === true ? { all } : { ids: ids ?? [] });
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScopes('notifications:write')
  @Unprotected('Only removes an own notice, and notices cannot be edited')
  async remove(@Req() request: Request, @Param('id', new ParseUUIDPipe()) id: string): Promise<void> {
    await this.store.remove(...this.ownerOf(request), [id]);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScopes('notifications:write')
  @Unprotected('Only removes own notices, and notices cannot be edited')
  async clear(@Req() request: Request): Promise<void> {
    await this.store.clear(...this.ownerOf(request));
  }

  /** The static credential belongs to nobody, so it has no notices. */
  private ownerOf(request: Request): [scopeKey: string, userId: string] {
    const userId = this.options.userIdOf(request);

    if (!userId) throw new ForbiddenException('Notifications are available to signed-in users only');

    return [this.options.resolveScopeKey(), userId];
  }
}
