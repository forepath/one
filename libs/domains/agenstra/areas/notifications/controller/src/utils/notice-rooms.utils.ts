import { type NoticeAudience, type NoticeData, textOf } from '@agenstra/notifications-api';
import { inAppUserRoom } from '@forepath/notification-delivery-api';

import { STAFF_ROOM, USER_ROOM_PREFIX, WORKSPACE_ROOM_PREFIX } from '../constants/notice-rooms.constants';
import type { NoticeRooms } from '../types/notice-rooms.types';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const idsOf = (rooms: readonly string[], prefix: string): string[] => [
  ...new Set(
    rooms
      .filter((room) => room.startsWith(prefix))
      .map((room) => room.slice(prefix.length))
      .filter((id) => UUID_PATTERN.test(id)),
  ),
];

export const workspaceRoom = (clientId: string): string => `${WORKSPACE_ROOM_PREFIX}${clientId}`;

/** Rooms of a notice. */
export function listNoticeRooms(audience: NoticeAudience, clientId: string | undefined, data: NoticeData): string[] {
  const userId = typeof audience === 'object' ? textOf(data, audience.initiator) : '';

  if (userId) return [inAppUserRoom(userId)];

  return audience === 'staff' || !clientId ? [STAFF_ROOM] : [workspaceRoom(clientId), STAFF_ROOM];
}

/** Whom the rooms mean. Unknown rooms and wrong ids mean nobody. */
export function parseNoticeRooms(rooms: readonly string[]): NoticeRooms {
  return {
    userIds: idsOf(rooms, USER_ROOM_PREFIX),
    workspaceIds: idsOf(rooms, WORKSPACE_ROOM_PREFIX),
    staff: rooms.includes(STAFF_ROOM),
  };
}
