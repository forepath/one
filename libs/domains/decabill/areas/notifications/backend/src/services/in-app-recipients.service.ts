import type { InAppNotificationRecipientResolver } from '@forepath/notification-delivery-api';
import { Injectable } from '@nestjs/common';

import { MAX_NOTICE_RECIPIENTS } from '../constants/notice-limits.constants';
import { STAFF_CUSTOMER_EVENTS_ROOM, STAFF_ROOM } from '../constants/notice-rooms.constants';
import { NoticeRecipientsRepository } from '../repositories/notice-recipients.repository';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    if (room === STAFF_ROOM) {
      result.staffAdmins = true;
    } else if (room === STAFF_CUSTOMER_EVENTS_ROOM) {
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
 * `staff:customer-events` = unlocked admins and managers with the "customer events" preference on (default off).
 * One query per room kind, always bound to the tenant; deduped and capped.
 */
@Injectable()
export class InAppRecipientsService implements InAppNotificationRecipientResolver {
  constructor(private readonly recipients: NoticeRecipientsRepository) {}

  async resolveUserIds(scopeKey: string, rooms: readonly string[]): Promise<string[]> {
    if (!scopeKey) {
      return [];
    }

    const parsed = parseRooms(rooms);
    const result = new Set<string>();
    const add = (ids: string[]): void => ids.forEach((id) => result.add(id));

    if (parsed.users.length > 0) {
      add(await this.recipients.listAccountIds(scopeKey, parsed.users));
    }

    if (parsed.profiles.length > 0) {
      add(await this.recipients.listProfileOwnerIds(scopeKey, parsed.profiles));
    }

    if (parsed.staffAdmins) {
      // Every customer-events recipient is an admin or manager, so this covers both staff rooms.
      add(await this.recipients.listStaffIds(scopeKey, false));
    } else if (parsed.staffCustomerEvents) {
      add(await this.recipients.listStaffIds(scopeKey, true));
    }

    return [...result].slice(0, MAX_NOTICE_RECIPIENTS);
  }
}
