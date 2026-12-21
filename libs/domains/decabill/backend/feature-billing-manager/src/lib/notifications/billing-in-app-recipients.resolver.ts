import { UserEntity, UserRole } from '@forepath/identity/backend';
import {
  IN_APP_NOTIFICATION_RECIPIENT_RESOLVER,
  type InAppNotificationRecipientResolver,
} from '@forepath/shared/backend';
import { Global, Injectable, Module } from '@nestjs/common';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { BILLING_STAFF_ADMINS_ROOM, BILLING_STAFF_CUSTOMER_EVENTS_ROOM } from './billing-in-app-notification.rooms';

/** Upper bound of stored recipients per event (staff fan-out of very large tenants). */
export const BILLING_IN_APP_MAX_RECIPIENTS = 5_000;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STAFF_ROLES = [UserRole.ADMIN, UserRole.MANAGER];

interface RoomIds {
  users: string[];
  profiles: string[];
  staffAdmins: boolean;
  staffCustomerEvents: boolean;
}

/** Splits room names (without scope prefix) into the kinds the resolver understands; unknown rooms are ignored. */
function parseRooms(rooms: readonly string[]): RoomIds {
  const result: RoomIds = { users: [], profiles: [], staffAdmins: false, staffCustomerEvents: false };

  for (const room of rooms) {
    if (room === BILLING_STAFF_ADMINS_ROOM) {
      result.staffAdmins = true;
    } else if (room === BILLING_STAFF_CUSTOMER_EVENTS_ROOM) {
      result.staffCustomerEvents = true;
    } else if (room.startsWith('user:')) {
      const id = room.slice('user:'.length);

      if (UUID_PATTERN.test(id)) {
        result.users.push(id);
      }
    } else if (room.startsWith('profile:')) {
      const id = room.slice('profile:'.length);

      if (UUID_PATTERN.test(id)) {
        result.profiles.push(id);
      }
    }
  }

  result.users = [...new Set(result.users)];
  result.profiles = [...new Set(result.profiles)];

  return result;
}

/**
 * Users behind the rooms of a Decabill in-app event, resolved when the event is stored (scope = tenant id):
 * `user:<id>` = that account, `profile:<id>` = the profile's owner, `staff:admins` = unlocked admins and managers,
 * `staff:customer-events` = unlocked admins and managers with the "customer events" preference on (default on).
 * One query per room kind, always bound to the tenant; deduped and capped.
 */
@Injectable()
export class BillingInAppRecipientsResolver implements InAppNotificationRecipientResolver {
  constructor(@InjectRepository(UserEntity) private readonly users: Repository<UserEntity>) {}

  async resolveUserIds(scopeKey: string, rooms: readonly string[]): Promise<string[]> {
    if (!scopeKey) {
      return [];
    }

    const parsed = parseRooms(rooms);
    const result = new Set<string>();
    const add = (ids: string[]): void => ids.forEach((id) => result.add(id));

    if (parsed.users.length > 0) {
      add(await this.userIdsInTenant(scopeKey, parsed.users));
    }

    if (parsed.profiles.length > 0) {
      add(await this.profileOwnerIds(scopeKey, parsed.profiles));
    }

    if (parsed.staffAdmins) {
      // Every customer-events recipient is an admin or manager, so this covers both staff rooms.
      add(await this.staffIds(scopeKey, false));
    } else if (parsed.staffCustomerEvents) {
      add(await this.staffIds(scopeKey, true));
    }

    return [...result].slice(0, BILLING_IN_APP_MAX_RECIPIENTS);
  }

  private async userIdsInTenant(tenantId: string, ids: string[]): Promise<string[]> {
    const rows = await this.users
      .createQueryBuilder('u')
      .select('u.id', 'id')
      .where('u.tenant_id = :tenantId', { tenantId })
      .andWhere('u.id IN (:...ids)', { ids })
      .getRawMany<{ id: string }>();

    return rows.map((row) => row.id);
  }

  private async profileOwnerIds(tenantId: string, profileIds: string[]): Promise<string[]> {
    const rows = await this.users
      .createQueryBuilder('u')
      .select('u.id', 'id')
      .innerJoin('billing_customer_profiles', 'profile', 'profile.user_id = u.id')
      .where('u.tenant_id = :tenantId', { tenantId })
      .andWhere('profile.id IN (:...profileIds)', { profileIds })
      .getRawMany<{ id: string }>();

    return rows.map((row) => row.id);
  }

  private async staffIds(tenantId: string, customerEventsOnly: boolean): Promise<string[]> {
    const query = this.users
      .createQueryBuilder('u')
      .select('u.id', 'id')
      .where('u.tenant_id = :tenantId', { tenantId })
      .andWhere('u.role IN (:...roles)', { roles: STAFF_ROLES })
      .andWhere('u.locked_at IS NULL')
      .orderBy('u.id', 'ASC')
      .limit(BILLING_IN_APP_MAX_RECIPIENTS);

    if (customerEventsOnly) {
      query
        .leftJoin(
          'billing_user_notification_preferences',
          'pref',
          'pref.tenant_id = u.tenant_id AND pref.user_id = u.id',
        )
        .andWhere('(pref.user_id IS NULL OR pref.customer_events = true)');
    }

    const rows = await query.getRawMany<{ id: string }>();

    return rows.map((row) => row.id);
  }
}

/**
 * Registers the resolver for the shared notification store. Global: the store (in the global in-app module) sees the
 * optional `IN_APP_NOTIFICATION_RECIPIENT_RESOLVER` from its own module and the global modules only.
 */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([UserEntity])],
  providers: [
    BillingInAppRecipientsResolver,
    { provide: IN_APP_NOTIFICATION_RECIPIENT_RESOLVER, useExisting: BillingInAppRecipientsResolver },
  ],
  exports: [IN_APP_NOTIFICATION_RECIPIENT_RESOLVER],
})
export class BillingInAppRecipientsModule {}
