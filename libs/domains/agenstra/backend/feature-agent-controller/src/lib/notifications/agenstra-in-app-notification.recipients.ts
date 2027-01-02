import { ClientEntity, ClientUserEntity, UserEntity, UserRole } from '@forepath/identity/backend';
import { INSTANCE_SCOPE_KEY, type InAppNotificationRecipientResolver } from '@forepath/notification-delivery-api';
import { Global, Injectable, Module } from '@nestjs/common';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { In, IsNull, Repository, type FindOptionsWhere } from 'typeorm';

import { AgenstraInAppNoticesService } from './agenstra-in-app-notices.service';
import { AGENSTRA_STAFF_ROOM } from './agenstra-in-app-notification.rules';
import { AGENSTRA_NOTICE_RECIPIENTS, AGENSTRA_NOTICES } from './agenstra-notification.tokens';

/** At most this many recipients per stored event. */
export const AGENSTRA_IN_APP_MAX_RECIPIENTS = 5_000;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const USER_ROOM_PREFIX = 'user:';
const CLIENT_ROOM_PREFIX = 'client:';

/** Parsed rooms of an event: named users, workspaces and whether staff (admins / managers) are addressed. */
interface ParsedRooms {
  userIds: Set<string>;
  clientIds: Set<string>;
  staff: boolean;
}

function parseRooms(rooms: readonly string[]): ParsedRooms {
  const parsed: ParsedRooms = { userIds: new Set(), clientIds: new Set(), staff: false };

  for (const room of rooms) {
    if (room === AGENSTRA_STAFF_ROOM) {
      parsed.staff = true;
    } else if (room.startsWith(USER_ROOM_PREFIX)) {
      const id = room.slice(USER_ROOM_PREFIX.length);

      if (UUID_PATTERN.test(id)) {
        parsed.userIds.add(id);
      }
    } else if (room.startsWith(CLIENT_ROOM_PREFIX)) {
      const id = room.slice(CLIENT_ROOM_PREFIX.length);

      if (UUID_PATTERN.test(id)) {
        parsed.clientIds.add(id);
      }
    }
  }

  return parsed;
}

/**
 * Users behind the rooms of an Agenstra event (resolved when the event is stored, so each recipient keeps its own
 * copy and read state):
 * - `user:<id>`: that user
 * - `client:<id>`: members and the creator of the workspace (the gateway's `getAccessibleClientIds` rule for users)
 * - `staff:admins`: admins and managers
 * Locked and unknown users are skipped; the result is deduplicated and capped ({@link AGENSTRA_IN_APP_MAX_RECIPIENTS}).
 * Queries: workspace members + workspace creators (only with workspace rooms), then one users query.
 */
@Injectable()
export class AgenstraInAppNotificationRecipientResolver implements InAppNotificationRecipientResolver {
  constructor(
    @InjectRepository(UserEntity) private readonly users: Repository<UserEntity>,
    @InjectRepository(ClientUserEntity) private readonly clientUsers: Repository<ClientUserEntity>,
    @InjectRepository(ClientEntity) private readonly clients: Repository<ClientEntity>,
  ) {}

  async resolveUserIds(scopeKey: string, rooms: readonly string[]): Promise<string[]> {
    if (scopeKey !== INSTANCE_SCOPE_KEY) {
      return [];
    }

    const { userIds, clientIds, staff } = parseRooms(rooms);
    const candidates = new Set(userIds);

    if (clientIds.size > 0) {
      const ids = [...clientIds];
      const [members, creators] = await Promise.all([
        this.clientUsers.find({ select: { userId: true }, where: { clientId: In(ids) } }),
        this.clients.find({ select: { id: true, userId: true }, where: { id: In(ids) } }),
      ]);

      for (const row of [...members, ...creators]) {
        if (row.userId) {
          candidates.add(row.userId);
        }
      }
    }

    const where: FindOptionsWhere<UserEntity>[] = [];

    if (candidates.size > 0) {
      where.push({ id: In([...candidates].slice(0, AGENSTRA_IN_APP_MAX_RECIPIENTS)), lockedAt: IsNull() });
    }

    if (staff) {
      where.push({ role: In([UserRole.ADMIN, UserRole.MANAGER]), lockedAt: IsNull() });
    }

    if (where.length === 0) {
      return [];
    }

    const users = await this.users.find({ select: { id: true }, where, take: AGENSTRA_IN_APP_MAX_RECIPIENTS });

    return [...new Set(users.map((user) => user.id))].slice(0, AGENSTRA_IN_APP_MAX_RECIPIENTS);
  }
}

/** Who gets a notice, and which events become one. Global, because the area `notification-delivery` asks for both. */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([UserEntity, ClientUserEntity, ClientEntity])],
  providers: [
    AgenstraInAppNotificationRecipientResolver,
    AgenstraInAppNoticesService,
    { provide: AGENSTRA_NOTICE_RECIPIENTS, useExisting: AgenstraInAppNotificationRecipientResolver },
    { provide: AGENSTRA_NOTICES, useExisting: AgenstraInAppNoticesService },
  ],
  exports: [AGENSTRA_NOTICE_RECIPIENTS, AGENSTRA_NOTICES],
})
export class AgenstraInAppNotificationRecipientsModule {}
