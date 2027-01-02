import {
  isAdministrativeRole,
  isMachineSocketUser,
  normalizeConsoleUserRole,
  SocketAuthService,
  UsersRepository,
} from '@forepath/identity/backend';
import {
  type InAppConnection,
  type InAppNotificationViewer,
  type InAppViewers,
  INSTANCE_SCOPE_KEY,
} from '@forepath/notification-delivery-api';
import { Injectable } from '@nestjs/common';

import { ClientsService } from '../services/clients.service';

import { AGENSTRA_STAFF_ROOM, agenstraClientRoom } from './agenstra-in-app-notification.rules';

/**
 * Who may receive notices: people with a session of the console. Access tokens, the static credential and locked users
 * are refused. Administrators and managers get the events of every workspace, all others those of their own workspaces.
 */
@Injectable()
export class AgenstraInAppViewersService implements InAppViewers {
  constructor(
    private readonly socketAuthService: SocketAuthService,
    private readonly usersRepository: UsersRepository,
    private readonly clientsService: ClientsService,
  ) {}

  async find({ headers, auth, transport }: InAppConnection): Promise<InAppNotificationViewer | null> {
    const header = headers['authorization'] ?? auth['Authorization'];
    // No `websocket` option: machine tokens (PAT / app tokens) are rejected by the auth service itself.
    const userInfo = await this.socketAuthService.validateAndGetUser(
      typeof header === 'string' ? header : undefined,
      undefined,
      { transportSocket: transport },
    );

    if (!userInfo || userInfo.isApiKeyAuth || isMachineSocketUser(userInfo) || !userInfo.userId) return null;

    // Current role and lock state from the users table (a token may carry a role that was revoked meanwhile).
    const user = await this.usersRepository.findById(userInfo.userId);

    if (!user || user.lockedAt) return null;

    const role = normalizeConsoleUserRole(user.role);
    const rooms = isAdministrativeRole(role)
      ? [AGENSTRA_STAFF_ROOM]
      : (await this.clientsService.getAccessibleClientIds(userInfo.userId, role, false, { amr: userInfo.amr })).map(
          agenstraClientRoom,
        );

    return { userId: userInfo.userId, scopeKey: INSTANCE_SCOPE_KEY, rooms };
  }
}
