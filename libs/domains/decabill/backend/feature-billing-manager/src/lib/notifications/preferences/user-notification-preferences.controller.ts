import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import { getTenantIdOrDefault, InAppNotificationRelayService } from '@forepath/shared/backend';
import { Body, Controller, ForbiddenException, Get, Optional, Patch, Req } from '@nestjs/common';

import {
  UpdateUserNotificationPreferencesDto,
  type UserNotificationPreferencesResponseDto,
} from './user-notification-preferences.dto';
import { UserNotificationPreferencesRepository } from './user-notification-preferences.repository';

/**
 * Own live-notification preferences of an admin or manager (the "Customer events" switch). Customers get 403 (they
 * always receive the events of their own profile). Personal access tokens need `employee_profile:admin` like the own
 * employee profile; the static credential has no account and is rejected.
 */
@Controller('notification-preferences')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
@RequireScopes('employee_profile:admin')
export class UserNotificationPreferencesController {
  constructor(
    private readonly preferences: UserNotificationPreferencesRepository,
    @Optional() private readonly relay?: InAppNotificationRelayService,
  ) {}

  @Get()
  async get(@Req() req: RequestWithUser): Promise<UserNotificationPreferencesResponseDto> {
    return await this.preferences.findForUser(this.requireUserId(req));
  }

  @Patch()
  async update(
    @Body() dto: UpdateUserNotificationPreferencesDto,
    @Req() req: RequestWithUser,
  ): Promise<UserNotificationPreferencesResponseDto> {
    const userId = this.requireUserId(req);
    const saved = await this.preferences.save(userId, { customerEvents: dto.customerEvents });

    // Open notification sockets of the user join / leave `staff:customer-events` right away.
    this.relay?.refreshUser(getTenantIdOrDefault(), userId);

    return saved;
  }

  private requireUserId(req: RequestWithUser): string {
    const userInfo = getUserFromRequest(req);

    if (userInfo.isApiKeyAuth || !userInfo.userId) {
      throw new ForbiddenException('Notification preferences are available to signed-in admins and managers only');
    }

    return userInfo.userId;
  }
}
