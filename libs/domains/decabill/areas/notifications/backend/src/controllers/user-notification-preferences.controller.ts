import type { UserNotificationPreferences } from '@decabill/notifications-api';
import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/shared/backend/util-access';
import { Unprotected } from '@forepath/shared/backend/util-versions';
import { Body, Controller, ForbiddenException, Get, Patch, Req } from '@nestjs/common';

import { UpdateUserNotificationPreferencesDto } from '../dto/update-user-notification-preferences.dto';
import { UserNotificationPreferencesService } from '../services/user-notification-preferences.service';

/**
 * Own live-notification preferences of an admin or manager (the "Customer events" switch). Customers get 403 (they
 * always receive the events of their own profile). Personal access tokens need `employee_profile:admin` like the own
 * employee profile; the static credential has no account and is rejected.
 */
@Controller('notification-preferences')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
@RequireScopes('employee_profile:admin')
export class UserNotificationPreferencesController {
  constructor(private readonly preferences: UserNotificationPreferencesService) {}

  @Get()
  async get(@Req() req: RequestWithUser): Promise<UserNotificationPreferences> {
    return await this.preferences.get(this.requireUserId(req));
  }

  @Patch()
  @Unprotected('One switch of the own account, the last change counts')
  async update(
    @Body() dto: UpdateUserNotificationPreferencesDto,
    @Req() req: RequestWithUser,
  ): Promise<UserNotificationPreferences> {
    return await this.preferences.update(this.requireUserId(req), {
      customerEvents: dto.customerEvents,
    });
  }

  private requireUserId(req: RequestWithUser): string {
    const userInfo = getUserFromRequest(req);

    if (userInfo.isApiKeyAuth || !userInfo.userId) {
      throw new ForbiddenException('Notification preferences are available to signed-in admins and managers only');
    }

    return userInfo.userId;
  }
}
