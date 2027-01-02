import type { OnGatewayConnection, OnGatewayDisconnect } from '@nestjs/websockets';
import type { Socket } from 'socket.io';

import type { SocketIdentity, SocketSessions } from './socket-sessions';

/** Gateway whose connections are signed in and checked by {@link SocketSessions}. */
export abstract class SessionGatewayBase<Viewer extends SocketIdentity>
  implements OnGatewayConnection, OnGatewayDisconnect
{
  protected abstract readonly sessions: SocketSessions<Viewer>;

  async handleConnection(socket: Socket): Promise<void> {
    await this.sessions.connect(socket);
  }

  handleDisconnect(socket: Socket): void {
    this.sessions.disconnect(socket);
  }
}
