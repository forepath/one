import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { UserNotificationPreferenceEntity } from './user-notification-preference.entity';

/** Defaults of accounts without a stored row: the events of all customers would flood admins of large tenants. */
export const DEFAULT_USER_NOTIFICATION_PREFERENCES = { customerEvents: false } as const;

export interface UserNotificationPreferences {
  customerEvents: boolean;
}

/** Tenant-bound access to `billing_user_notification_preferences` (current tenant context). */
@Injectable()
export class UserNotificationPreferencesRepository {
  constructor(
    @InjectRepository(UserNotificationPreferenceEntity)
    private readonly repository: Repository<UserNotificationPreferenceEntity>,
  ) {}

  /** Stored preferences or the defaults. */
  async findForUser(userId: string): Promise<UserNotificationPreferences> {
    const row = await this.repository.findOne({ where: { tenantId: getRequiredTenantId(), userId } });

    return { customerEvents: row ? row.customerEvents : DEFAULT_USER_NOTIFICATION_PREFERENCES.customerEvents };
  }

  async save(userId: string, changes: Partial<UserNotificationPreferences>): Promise<UserNotificationPreferences> {
    const tenantId = getRequiredTenantId();
    const existing = await this.repository.findOne({ where: { tenantId, userId } });
    const entity =
      existing ??
      this.repository.create({
        tenantId,
        userId,
        customerEvents: DEFAULT_USER_NOTIFICATION_PREFERENCES.customerEvents,
      });

    if (typeof changes.customerEvents === 'boolean') {
      entity.customerEvents = changes.customerEvents;
    }

    const saved = await this.repository.save(entity);

    return { customerEvents: saved.customerEvents };
  }
}
