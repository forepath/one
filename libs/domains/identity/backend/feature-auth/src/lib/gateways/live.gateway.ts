import {
  isMachineSocketUser,
  normalizeConsoleUserRole,
  patScopeSatisfied,
  type SocketEventScopes,
  UserRole,
  websocketScope,
} from '@forepath/identity/backend/util-auth';
import { LiveConnection } from '@forepath/shared/backend/util-access';
import {
  LIVE_CHANGED_EVENT,
  LIVE_MODULE_OPTIONS,
  LIVE_NAMESPACE,
  LIVE_WATCH_MESSAGE,
  LiveBusService,
  LiveGatewayBase,
  type LiveModuleOptions,
  LiveRegistry,
  type LiveViewer,
  type SocketSignIn,
} from '@forepath/shared/backend/util-live';
import { resolveWebsocketCorsOrigin } from '@forepath/shared/shared/util-network-address';
import { Inject } from '@nestjs/common';
import { WebSocketGateway } from '@nestjs/websockets';
import type { Socket } from 'socket.io';

import { UsersRepository } from '../repositories/users.repository';
import { SocketAuthService } from '../services/socket-auth.service';

const LIVE_WEBSOCKET = 'live';

/** Without the scope of an area, an access token does not learn about its changes. */
export const LIVE_SOCKET_INBOUND_SCOPES: SocketEventScopes = {
  [LIVE_WATCH_MESSAGE]: [websocketScope(LIVE_WEBSOCKET, 'read')],
};
export const LIVE_SOCKET_OUTBOUND_SCOPES: SocketEventScopes = {
  [LIVE_CHANGED_EVENT]: [websocketScope(LIVE_WEBSOCKET, 'read')],
};

/** The live updates of a console. The sign-in is the same as for the API. */
@LiveConnection({
  access: 'signedIn',
  inbound: LIVE_SOCKET_INBOUND_SCOPES,
  outbound: LIVE_SOCKET_OUTBOUND_SCOPES,
})
@WebSocketGateway({
  namespace: process.env.LIVE_WEBSOCKET_NAMESPACE || LIVE_NAMESPACE,
  cors: { origin: resolveWebsocketCorsOrigin() },
})
export class LiveGateway extends LiveGatewayBase {
  constructor(
    bus: LiveBusService,
    registry: LiveRegistry,
    @Inject(LIVE_MODULE_OPTIONS) private readonly moduleOptions: LiveModuleOptions,
    private readonly socketAuth: SocketAuthService,
    private readonly users: UsersRepository,
  ) {
    super(bus, registry, moduleOptions);
  }

  protected async authenticate(socket: Socket): Promise<SocketSignIn<LiveViewer> | null> {
    const revalidate = () => this.findViewer(socket);
    const viewer = await revalidate();

    return viewer && { viewer, revalidate };
  }

  private async findViewer(socket: Socket): Promise<LiveViewer | null> {
    const { headers, auth } = socket.handshake;
    const scope = this.moduleOptions.scopeOfConnection({ headers, auth });

    if (!scope) return null;

    const authorization = headers.authorization ?? (auth?.['Authorization'] as unknown);
    const user = await this.socketAuth.validateAndGetUser(
      typeof authorization === 'string' ? authorization : undefined,
      scope.tenantId,
      { websocket: LIVE_WEBSOCKET, transportSocket: socket.request?.socket },
    );

    if (!user) return null;

    const { scopeKey } = scope;

    if (user.isApiKeyAuth) {
      return { userId: user.user?.id ?? '', scopeKey, roles: [UserRole.ADMIN], usesToken: false, hasScope: () => true };
    }

    // The token may be older than a new role or a lock
    const account = user.userId ? await this.users.findById(user.userId) : null;

    if (!account || account.lockedAt) return null;

    const usesToken = isMachineSocketUser(user);

    return {
      userId: account.id,
      scopeKey,
      roles: [normalizeConsoleUserRole(account.role)],
      usesToken,
      hasScope: (required) => !usesToken || patScopeSatisfied(user.scopes ?? [], required),
    };
  }
}
