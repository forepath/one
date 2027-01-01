import type { Server, Socket } from 'socket.io';

import { type SocketIdentity, SocketSessions } from './socket-sessions';

const anna: SocketIdentity = { userId: 'anna', scopeKey: 'acme' };

describe('SocketSessions', () => {
  const revalidate = jest.fn<Promise<SocketIdentity | null>, []>();
  let sessions: SocketSessions<SocketIdentity>;
  let signIn: (socket: Socket, next: () => void) => void;

  const connect = async (id: string): Promise<jest.Mock> => {
    const disconnect = jest.fn();
    const socket = { id, data: {}, disconnect } as unknown as Socket;

    await new Promise<void>((resolve) => signIn(socket, resolve));
    await sessions.connect(socket);

    return disconnect;
  };

  beforeEach(() => {
    revalidate.mockReset().mockResolvedValue(anna);
    sessions = new SocketSessions({
      name: 'test',
      authenticate: async () => ({ viewer: anna, revalidate }),
      onViewer: jest.fn(),
      maxPerUser: 2,
    });
    sessions.attach({ use: (handler: typeof signIn) => (signIn = handler) } as unknown as Server);
  });

  afterEach(() => sessions.stop());

  it('closes the oldest tab beyond the limit', async () => {
    const [first, second, third] = [await connect('1'), await connect('2'), await connect('3')];

    expect(first).toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
    expect(third).not.toHaveBeenCalled();
  });

  it('ends a connection that cannot be checked three times in a row', async () => {
    const disconnect = await connect('1');

    revalidate.mockRejectedValue(new Error('no database'));
    await sessions.checkAll();
    await sessions.checkAll();
    expect(disconnect).not.toHaveBeenCalled();

    await sessions.checkAll();
    expect(disconnect).toHaveBeenCalled();
  });

  it('ends the connection if it belongs to somebody else now', async () => {
    const disconnect = await connect('1');

    revalidate.mockResolvedValue({ ...anna, scopeKey: 'other' });
    await sessions.recheck('acme', 'anna');

    expect(disconnect).toHaveBeenCalled();
    expect(sessions.ofScope('acme')).toEqual([]);
  });
});
