import type { UserNotificationPreferences } from '@decabill/notifications-api';
import { IN_APP_DELIVERY, type InAppDelivery } from '@forepath/notification-delivery-api';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { Inject, Injectable } from '@nestjs/common';

import { UserNotificationPreferencesRepository } from '../repositories/user-notification-preferences.repository';

/** What an admin or manager wants to be told about in the console. */
@Injectable()
export class UserNotificationPreferencesService {
  constructor(
    private readonly preferences: UserNotificationPreferencesRepository,
    @Inject(IN_APP_DELIVERY) private readonly notices: InAppDelivery,
  ) {}

  async get(userId: string): Promise<UserNotificationPreferences> {
    return await this.preferences.getForUser(userId);
  }

  async update(userId: string, changes: Partial<UserNotificationPreferences>): Promise<UserNotificationPreferences> {
    const saved = await this.preferences.save(userId, changes);

    // Open notification sockets of the user join / leave `staff:customer-events` right away.
    this.notices.refreshUser(getTenantIdOrDefault(), userId);

    return saved;
  }
}
