import {
  isMachineSocketUser,
  normalizeConsoleUserRole,
  patScopeSatisfied,
  UserRole,
} from '@forepath/identity/backend/util-auth';
import { LiveConnection } from '@forepath/shared/backend/util-access';
import {
  LIVE_MODULE_OPTIONS,
  LIVE_NAMESPACE,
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

import {
  LIVE_SOCKET_INBOUND_SCOPES,
  LIVE_SOCKET_OUTBOUND_SCOPES,
  LIVE_WEBSOCKET,
} from '../constants/live-socket.scopes';
import { UsersRepository } from '../repositories/users.repository';
import { SocketAuthService } from '../services/socket-auth.service';

/** The live updates of a console. The sign-in is the same as for the API. */
@LiveConnection({
  access: 'signedIn',
  inbound: LIVE_SOCKET_INBOUND_SCOPES,
  outbound: LIVE_SOCKET_OUTBOUND_SCOPES,
})
@WebSocketGateway({
  namespace: LIVE_NAMESPACE,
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
