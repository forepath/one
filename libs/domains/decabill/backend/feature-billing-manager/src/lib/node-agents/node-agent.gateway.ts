import { NODE_AGENT_SOCKET_NAMESPACE } from '@forepath/decabill/shared/util-node-agent-protocol';
import { readIncomingTenantIdFromHandshake } from '@forepath/shared/backend';
import { LiveConnection } from '@forepath/shared/backend/util-access';
import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  type OnGatewayConnection,
  type OnGatewayDisconnect,
  type OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';

import { NodeAgentSessionsService, type AuthenticatedAgent } from './services/node-agent-sessions.service';

interface NodeAgentSocketData {
  tenantId?: string;
  nodeAgentId?: string;
  authenticated?: AuthenticatedAgent;
  /**
   * Gateway instance that owns the session. The billing module can be registered more than once on the same namespace
   * (API and queue module imports); only one registration may authenticate, accept and decrypt, otherwise the nonce
   * would count as replayed and the strictly ordered frame counter would break.
   */
  owner?: NodeAgentGateway;
}

type NodeAgentSocket = Socket & { data: NodeAgentSocketData };

/**
 * Socket.IO namespace of the node agents. Separate from every user-facing socket: user sessions, personal access
 * tokens and API keys are not accepted here, only the signed connect of an enrolled agent (see
 * NodeAgentSessionsService.authenticate). Payloads are end-to-end encrypted inside `frame` events; agents are not
 * browsers, so no CORS origin is allowed.
 */
@LiveConnection({ access: 'service' })
@WebSocketGateway({
  namespace: process.env['NODE_AGENT_WEBSOCKET_NAMESPACE'] || NODE_AGENT_SOCKET_NAMESPACE,
  cors: { origin: false },
})
export class NodeAgentGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(NodeAgentGateway.name);

  constructor(private readonly sessions: NodeAgentSessionsService) {}

  afterInit(server: Server): void {
    server.use(async (socket, next) => {
      if ((socket as NodeAgentSocket).data?.authenticated) {
        next();

        return;
      }

      const tenantId = readIncomingTenantIdFromHandshake(
        socket.handshake?.headers as Record<string, unknown> | undefined,
        socket.handshake?.auth as Record<string, unknown> | undefined,
      );

      try {
        const authenticated = tenantId ? await this.sessions.authenticate(socket.handshake?.auth, tenantId) : null;

        if (!authenticated) {
          next(new Error('Unauthorized'));

          return;
        }

        (socket as NodeAgentSocket).data = {
          tenantId,
          nodeAgentId: authenticated.agent.id,
          authenticated,
          owner: this,
        };
        next();
      } catch (error) {
        this.logger.warn(`Node agent handshake failed: ${(error as Error).message}`);
        next(new Error('Unauthorized'));
      }
    });
  }

  async handleConnection(socket: NodeAgentSocket): Promise<void> {
    const authenticated = socket.data?.authenticated;

    if (authenticated && socket.data.owner !== this) {
      return;
    }

    if (!authenticated) {
      socket.disconnect(true);

      return;
    }

    try {
      await this.sessions.open(
        {
          id: socket.id,
          emit: (event: string, value: unknown) => socket.emit(event, value),
          disconnect: () => socket.disconnect(true),
        },
        authenticated,
        socket.handshake?.auth,
      );
      this.logger.log(`Node agent ${authenticated.agent.id} connected`);
    } catch (error) {
      this.logger.warn(`Node agent session could not be opened: ${(error as Error).message}`);
      socket.disconnect(true);
    }
  }

  async handleDisconnect(socket: NodeAgentSocket): Promise<void> {
    if (socket.data?.owner !== this) return;

    await this.sessions.close(socket.id, socket.data?.nodeAgentId);
  }

  @SubscribeMessage('frame')
  async onFrame(@ConnectedSocket() socket: NodeAgentSocket, @MessageBody() frame: unknown): Promise<void> {
    if (socket.data?.owner !== this) return;

    await this.sessions.handleFrame(socket.id, socket.data?.nodeAgentId, frame);
  }
}
