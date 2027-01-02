import { CONSOLE_SESSIONS, type ConsoleSessions } from '@agenstra/notifications-api';
import {
  type InAppConnection,
  type InAppNotificationViewer,
  type InAppViewers,
  INSTANCE_SCOPE_KEY,
} from '@forepath/notification-delivery-api';
import { Inject, Injectable } from '@nestjs/common';

import { STAFF_ROOM } from '../constants/notice-rooms.constants';
import { workspaceRoom } from '../utils/notice-rooms.utils';

/**
 * Who may receive notices: people with a session of the console. Administrators and managers get the events of every
 * workspace, all others those of their own workspaces.
 */
@Injectable()
export class InAppViewersService implements InAppViewers {
  constructor(@Inject(CONSOLE_SESSIONS) private readonly sessions: ConsoleSessions) {}

  async find({ headers, auth, transport }: InAppConnection): Promise<InAppNotificationViewer | null> {
    const header = headers['authorization'] ?? auth['Authorization'];
    const authorization = typeof header === 'string' ? header : undefined;
    const session = await this.sessions.find({ authorization, transport });

    if (!session) return null;

    const { userId, isStaff, workspaceIds } = session;

    return { userId, scopeKey: INSTANCE_SCOPE_KEY, rooms: isStaff ? [STAFF_ROOM] : workspaceIds.map(workspaceRoom) };
  }
}
