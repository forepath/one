import { WORKSPACES, type WorkspacesApi } from '@agenstra/workspaces-api';
import {
  ClientUsersRepository,
  SocketAuthService,
  attachMachineSocketSession,
  buildRequestFromSocketUser,
  ensureClientAccess,
  socketRoomsForUser,
  type SocketUserInfo,
} from '@forepath/identity/backend';
import { LiveConnection } from '@forepath/shared/backend/util-access';
import { resolveWebsocketCorsOrigin } from '@forepath/shared/shared/util-network-address';
import { Inject, ForbiddenException, Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

import {
  AGENSTRA_WEBSOCKETS,
  TICKETS_SOCKET_INBOUND_SCOPES,
  TICKETS_SOCKET_OUTBOUND_SCOPES,
} from '../auth/agenstra-websocket.scopes';
import { TicketBoardRealtimeService } from '../services/ticket-board-realtime.service';

interface SetClientPayload {
  clientId?: string;
}

@LiveConnection({
  access: 'signedIn',
  inbound: TICKETS_SOCKET_INBOUND_SCOPES,
  outbound: TICKETS_SOCKET_OUTBOUND_SCOPES,
})
@WebSocketGateway({
  namespace: process.env.TICKETS_WEBSOCKET_NAMESPACE || 'socket/tickets',
  cors: {
    origin: resolveWebsocketCorsOrigin(),
  },
})
export class TicketsBoardGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(TicketsBoardGateway.name);
  private readonly selectedClientBySocket = new Map<string, string>();
  private readonly settingClientBySocket = new Map<string, string>();

  constructor(
    @Inject(WORKSPACES) private readonly clientsRepository: WorkspacesApi,
    private readonly clientUsersRepository: ClientUsersRepository,
    private readonly socketAuthService: SocketAuthService,
    private readonly ticketBoardRealtime: TicketBoardRealtimeService,
  ) {}

  afterInit(server: Server): void {
    this.ticketBoardRealtime.attachServer(server);
    server.use(async (socket, next) => {
      const authHeader = socket.handshake?.headers?.authorization ?? socket.handshake?.auth?.Authorization;
      // mtls: the handshake connection carries the TLS client certificate, if one was presented.
      const authOptions = { websocket: AGENSTRA_WEBSOCKETS.tickets, transportSocket: socket.request?.socket };
      const userInfo = await this.socketAuthService.validateAndGetUser(authHeader, undefined, authOptions);

      if (!userInfo) {
        this.logger.warn(`Tickets WS rejected: missing or invalid authorization for socket ${socket.id}`);
        next(new Error('Unauthorized'));

        return;
      }

      (socket as Socket & { data: { userInfo: typeof userInfo } }).data = { userInfo };
      // PAT / app tokens: per-event scopes and live session re-checks (no-op for interactive sessions).
      attachMachineSocketSession(socket, userInfo, {
        inboundEvents: TICKETS_SOCKET_INBOUND_SCOPES,
        revalidate: () => this.socketAuthService.validateAndGetUser(authHeader, undefined, authOptions),
        logger: this.logger,
      });
      next();
    });
  }

  handleConnection(socket: Socket): void {
    this.logger.debug(`Tickets board client connected: ${socket.id}`);
  }

  handleDisconnect(socket: Socket): void {
    const prev = this.selectedClientBySocket.get(socket.id);

    if (prev) {
      this.leaveClientRooms(socket, prev);
    }

    this.selectedClientBySocket.delete(socket.id);
    this.settingClientBySocket.delete(socket.id);
  }

  @SubscribeMessage('setClient')
  async handleSetClient(@MessageBody() data: SetClientPayload, @ConnectedSocket() socket: Socket): Promise<void> {
    const clientId = data?.clientId;

    if (!clientId) {
      socket.emit('error', { message: 'clientId is required' });

      return;
    }

    const currentSetting = this.settingClientBySocket.get(socket.id);
    const currentSelected = this.selectedClientBySocket.get(socket.id);

    if (currentSetting === clientId) {
      this.logger.debug(`setClient already in progress for socket ${socket.id} and clientId ${clientId}`);

      return;
    }

    if (currentSelected === clientId && !currentSetting) {
      this.logger.debug(`Client ${clientId} already selected for tickets socket ${socket.id}`);
      socket.emit('setClientSuccess', { message: 'Client context already set', clientId });

      return;
    }

    this.settingClientBySocket.set(socket.id, clientId);

    try {
      const userInfo = (socket as Socket & { data?: { userInfo?: Parameters<typeof buildRequestFromSocketUser>[0] } })
        .data?.userInfo;

      if (!userInfo) {
        this.settingClientBySocket.delete(socket.id);
        socket.emit('error', { message: 'Unauthorized' });

        return;
      }

      await ensureClientAccess(
        this.clientsRepository,
        this.clientUsersRepository,
        clientId,
        buildRequestFromSocketUser(userInfo),
      );

      if (currentSelected && currentSelected !== clientId) {
        this.leaveClientRooms(socket, currentSelected);
      }

      for (const room of this.clientRooms(socket, clientId)) {
        await socket.join(room);
      }

      this.selectedClientBySocket.set(socket.id, clientId);
      socket.emit('setClientSuccess', { message: 'Client context set', clientId });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);

      this.logger.warn(`setClient failed for socket ${socket.id}: ${message}`);
      socket.emit('error', {
        message:
          error instanceof ForbiddenException
            ? 'You do not have access to this client'
            : 'Unable to set client context',
      });
    } finally {
      this.settingClientBySocket.delete(socket.id);
    }
  }

  /** Workspace room for interactive sockets; scope-permitted per-event rooms for PAT / app token sockets. */
  private clientRooms(socket: Socket, clientId: string): string[] {
    const userInfo = (socket as Socket & { data?: { userInfo?: SocketUserInfo } }).data?.userInfo;

    return socketRoomsForUser(
      userInfo,
      TicketBoardRealtimeService.clientRoom(clientId),
      TICKETS_SOCKET_OUTBOUND_SCOPES,
    );
  }

  private leaveClientRooms(socket: Socket, clientId: string): void {
    for (const room of this.clientRooms(socket, clientId)) {
      void socket.leave(room);
    }
  }
}
