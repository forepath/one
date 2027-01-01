import {
  isMachineSocketUser,
  normalizeConsoleUserRole,
  SocketAuthService,
  UserRole,
  UsersRepository,
} from '@forepath/identity/backend';
import {
  IN_APP_NOTIFICATIONS_DEFAULT_NAMESPACE,
  InAppNotificationBusService,
  InAppNotificationGatewayBase,
  readIncomingTenantIdFromHandshake,
  runWithTenantId,
  type InAppNotificationSocketAuthResult,
  type InAppNotificationViewer,
} from '@forepath/shared/backend';
import { LiveConnection } from '@forepath/shared/backend/util-access';
import { resolveWebsocketCorsOrigin } from '@forepath/shared/shared/util-network-address';
import { WebSocketGateway } from '@nestjs/websockets';
import type { Socket } from 'socket.io';

import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';

import {
  BILLING_STAFF_ADMINS_ROOM,
  BILLING_STAFF_CUSTOMER_EVENTS_ROOM,
  billingProfileRoom,
} from './billing-in-app-notification.rooms';
import { UserNotificationPreferencesRepository } from './preferences/user-notification-preferences.repository';

/**
 * Live notifications of the billing console (`socket/notifications`: toasts + notification center). Any interactive
 * console session of the handshake tenant (customers included); PATs, app tokens, the static credential and locked
 * accounts are rejected. Rooms: the own customer profile (`profile:<id>`), `staff:admins` for admins / managers and
 * `staff:customer-events` for admins / managers with the "customer events" preference (default on). Sessions are
 * re-validated periodically and on preference / role / profile changes.
 */
@LiveConnection({ access: 'interactive' })
@WebSocketGateway({
  namespace: process.env.NOTIFICATIONS_WEBSOCKET_NAMESPACE || IN_APP_NOTIFICATIONS_DEFAULT_NAMESPACE,
  cors: { origin: resolveWebsocketCorsOrigin() },
})
export class BillingNotificationsGateway extends InAppNotificationGatewayBase {
  constructor(
    bus: InAppNotificationBusService,
    private readonly socketAuthService: SocketAuthService,
    private readonly usersRepository: UsersRepository,
    private readonly customerProfiles: CustomerProfilesRepository,
    private readonly preferences: UserNotificationPreferencesRepository,
  ) {
    super(bus);
  }

  protected async authenticate(socket: Socket): Promise<InAppNotificationSocketAuthResult | null> {
    const tenantId = readIncomingTenantIdFromHandshake(
      socket.handshake?.headers as Record<string, unknown> | undefined,
      socket.handshake?.auth as Record<string, unknown> | undefined,
    );
    const rawHeader = socket.handshake?.headers?.authorization ?? socket.handshake?.auth?.['Authorization'];
    const authHeader = typeof rawHeader === 'string' ? rawHeader : undefined;

    if (!tenantId) {
      return null;
    }

    const check = async (): Promise<InAppNotificationViewer | null> => {
      // No `websocket` option: machine tokens (PAT / app tokens) are rejected by the auth service itself.
      const userInfo = await this.socketAuthService.validateAndGetUser(authHeader, tenantId, {
        transportSocket: socket.request?.socket,
      });

      if (!userInfo || userInfo.isApiKeyAuth || isMachineSocketUser(userInfo) || !userInfo.userId) {
        return null;
      }

      const userId = userInfo.userId;
      // The current role and lock state from the users table (a token may outlive a role change or a lock).
      const user = await this.usersRepository.findByIdForTenant(userId, tenantId);

      if (!user || user.lockedAt) {
        return null;
      }

      const role = normalizeConsoleUserRole(user.role);
      const rooms = await runWithTenantId(tenantId, async () => {
        const result: string[] = [];
        const profile = await this.customerProfiles.findByUserId(userId);

        if (profile) {
          result.push(billingProfileRoom(profile.id));
        }

        if (role === UserRole.ADMIN || role === UserRole.MANAGER) {
          result.push(BILLING_STAFF_ADMINS_ROOM);

          if ((await this.preferences.findForUser(userId)).customerEvents) {
            result.push(BILLING_STAFF_CUSTOMER_EVENTS_ROOM);
          }
        }

        return result;
      });

      return { userId, scopeKey: tenantId, rooms };
    };
    const viewer = await check();

    return viewer ? { viewer, revalidate: check } : null;
  }
}
