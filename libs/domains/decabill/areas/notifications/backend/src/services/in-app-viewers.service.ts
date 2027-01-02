import {
  CONSOLE_SESSIONS,
  type ConsoleSessions,
  RECIPIENT_DIRECTORY,
  type RecipientDirectory,
} from '@decabill/notifications-api';
import type { InAppConnection, InAppNotificationViewer, InAppViewers } from '@forepath/notification-delivery-api';
import { readIncomingTenantIdFromHandshake, runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { Inject, Injectable } from '@nestjs/common';

import { STAFF_CUSTOMER_EVENTS_ROOM, STAFF_ROOM } from '../constants/notice-rooms.constants';
import { UserNotificationPreferencesRepository } from '../repositories/user-notification-preferences.repository';
import { profileRoom } from '../utils/notice-rooms.utils';

/**
 * Who may receive messages: people with a session of the console, customers included. Everybody gets the messages of
 * the own customer profile. Administrators and managers also get those of the operation and, when they want it, those
 * of all customers.
 */
@Injectable()
export class InAppViewersService implements InAppViewers {
  constructor(
    @Inject(CONSOLE_SESSIONS) private readonly sessions: ConsoleSessions,
    @Inject(RECIPIENT_DIRECTORY) private readonly directory: RecipientDirectory,
    private readonly preferences: UserNotificationPreferencesRepository,
  ) {}

  async find({ headers, auth, transport }: InAppConnection): Promise<InAppNotificationViewer | null> {
    const tenantId = readIncomingTenantIdFromHandshake(headers, auth);
    const header = headers['authorization'] ?? auth['Authorization'];

    if (!tenantId) return null;

    const session = await this.sessions.find({
      authorization: typeof header === 'string' ? header : undefined,
      tenantId,
      transport,
    });

    if (!session) return null;

    const { userId, isStaff } = session;
    const rooms = await runWithTenantId(tenantId, () => this.listRooms(userId, isStaff));

    return { userId, scopeKey: tenantId, rooms };
  }

  private async listRooms(userId: string, isStaff: boolean): Promise<string[]> {
    const profile = await this.directory.findProfile(userId);
    const rooms = profile ? [profileRoom(profile.id)] : [];

    if (!isStaff) return rooms;

    const { customerEvents } = await this.preferences.getForUser(userId);

    return [...rooms, STAFF_ROOM, ...(customerEvents ? [STAFF_CUSTOMER_EVENTS_ROOM] : [])];
  }
}
