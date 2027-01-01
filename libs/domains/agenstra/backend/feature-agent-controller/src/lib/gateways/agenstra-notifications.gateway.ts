import {
  isAdministrativeRole,
  isMachineSocketUser,
  normalizeConsoleUserRole,
  SocketAuthService,
  UsersRepository,
} from '@forepath/identity/backend';
import {
  IN_APP_NOTIFICATIONS_DEFAULT_NAMESPACE,
  INSTANCE_SCOPE_KEY,
  InAppNotificationBusService,
  InAppNotificationGatewayBase,
  type InAppNotificationSocketAuthResult,
  type InAppNotificationViewer,
} from '@forepath/shared/backend';
import { LiveConnection } from '@forepath/shared/backend/util-access';
import { resolveWebsocketCorsOrigin } from '@forepath/shared/shared/util-network-address';
import { WebSocketGateway } from '@nestjs/websockets';
import type { Socket } from 'socket.io';

import { AGENSTRA_STAFF_ROOM, agenstraClientRoom } from '../notifications/agenstra-in-app-notification.rules';
import { ClientsService } from '../services/clients.service';

/**
 * In-app notifications of the agent console (`socket/notifications`): toasts and the notification center. Interactive
 * console sessions only; PATs, app tokens and the static credential (API key / mTLS) are rejected, locked users too.
 * Rooms: `client:<id>` for every workspace the user is a member or creator of, `staff:admins` for admins and
 * managers (they may access every workspace; workspace events are sent to that room as well). Sessions are
 * re-validated periodically and after membership / role changes.
 */
@LiveConnection({ access: 'interactive' })
@WebSocketGateway({
  namespace: process.env.NOTIFICATIONS_WEBSOCKET_NAMESPACE || IN_APP_NOTIFICATIONS_DEFAULT_NAMESPACE,
  cors: { origin: resolveWebsocketCorsOrigin() },
})
export class AgenstraNotificationsGateway extends InAppNotificationGatewayBase {
  constructor(
    bus: InAppNotificationBusService,
    private readonly socketAuthService: SocketAuthService,
    private readonly usersRepository: UsersRepository,
    private readonly clientsService: ClientsService,
  ) {
    super(bus);
  }

  protected async authenticate(socket: Socket): Promise<InAppNotificationSocketAuthResult | null> {
    const rawHeader = socket.handshake?.headers?.authorization ?? socket.handshake?.auth?.['Authorization'];
    const authHeader = typeof rawHeader === 'string' ? rawHeader : undefined;
    const check = async (): Promise<InAppNotificationViewer | null> => {
      // No `websocket` option: machine tokens (PAT / app tokens) are rejected by the auth service itself.
      const userInfo = await this.socketAuthService.validateAndGetUser(authHeader, undefined, {
        transportSocket: socket.request?.socket,
      });

      if (!userInfo || userInfo.isApiKeyAuth || isMachineSocketUser(userInfo) || !userInfo.userId) {
        return null;
      }

      // Current role and lock state from the users table (a token may carry a role that was revoked meanwhile).
      const user = await this.usersRepository.findById(userInfo.userId);

      if (!user || user.lockedAt) {
        return null;
      }

      const role = normalizeConsoleUserRole(user.role);
      const rooms = isAdministrativeRole(role)
        ? [AGENSTRA_STAFF_ROOM]
        : (await this.clientsService.getAccessibleClientIds(userInfo.userId, role, false, { amr: userInfo.amr })).map(
            agenstraClientRoom,
          );

      return { userId: userInfo.userId, scopeKey: INSTANCE_SCOPE_KEY, rooms };
    };
    const viewer = await check();

    return viewer ? { viewer, revalidate: check } : null;
  }
}
