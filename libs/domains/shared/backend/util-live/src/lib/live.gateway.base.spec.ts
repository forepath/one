import type { Server, Socket } from 'socket.io';

import { live } from './live';
import type { LiveBusService } from './live-bus.service';
import { LiveRegistry } from './live-registry.service';
import { LiveGatewayBase } from './live.gateway.base';
import type { LiveAccess, LiveBusMessage, LiveModuleOptions, LiveViewer } from './live.types';
import type { SocketSignIn } from './socket-sessions';

class Access implements LiveAccess {
  canReadAll({ roles }: LiveViewer): boolean {
    return roles.includes('admin');
  }

  async readersOf(ids: readonly string[]): Promise<ReadonlyMap<string, readonly string[]>> {
    return new Map(ids.map((id) => [id, [id === 'own' ? 'anna' : 'ben']]));
  }
}

const options: LiveModuleOptions = {
  applicationId: 'test',
  scopeOfConnection: () => ({ scopeKey: 'acme' }),
  currentScope: () => 'acme',
  runInScope: (_scope, task) => task(),
};
let current: LiveViewer | null;

class TestGateway extends LiveGatewayBase {
  constructor(bus: LiveBusService, registry: LiveRegistry) {
    super(bus, registry, options);
  }

  protected async authenticate(): Promise<SocketSignIn<LiveViewer> | null> {
    return current && { viewer: current, revalidate: async () => current };
  }
}

const viewer = (rest: Partial<LiveViewer> = {}): LiveViewer => ({
  userId: 'anna',
  scopeKey: 'acme',
  roles: [],
  usesToken: false,
  hasScope: () => true,
  ...rest,
});
const settle = () => new Promise((resolve) => setImmediate(resolve));

describe('LiveGatewayBase', () => {
  let gateway: TestGateway;
  let signIn: (socket: Socket, next: (error?: Error) => void) => void;
  let receive: (message: LiveBusMessage) => void;

  const connect = async (): Promise<{ socket: Socket; emit: jest.Mock; disconnect: jest.Mock; error?: Error }> => {
    const emit = jest.fn();
    const disconnect = jest.fn();
    const socket = { id: 'socket', data: {}, emit, disconnect } as unknown as Socket;
    const error = await new Promise<Error | undefined>((resolve) => signIn(socket, resolve));

    await gateway.handleConnection(socket);

    return { socket, emit, disconnect, error };
  };
  const change = async (id: string, scopeKey = 'acme'): Promise<void> => {
    receive({ kind: 'changes', scopeKey, changes: [{ area: 'invoices', id, action: 'updated' }] });
    await settle();
  };

  beforeEach(() => {
    const registry = new LiveRegistry();

    registry.register(live('invoices', { access: Access, scope: 'invoices:read' }), new Access());
    gateway = new TestGateway(
      { subscribe: (handler: typeof receive) => ((receive = handler), jest.fn()) } as unknown as LiveBusService,
      registry,
    );
    gateway.afterInit({ use: (handler: typeof signIn) => (signIn = handler) } as unknown as Server);
    current = viewer();
  });

  afterEach(() => gateway.onModuleDestroy());

  it('refuses a connection without a session', async () => {
    current = null;

    const { error, disconnect } = await connect();

    expect(error?.message).toBe('Unauthorized');
    expect(disconnect).toHaveBeenCalledWith(true);
  });

  it('sends nothing before the tab says what it shows', async () => {
    const { emit } = await connect();

    await change('own');

    expect(emit).not.toHaveBeenCalled();
  });

  it('tells a customer only about the own entry of the own tenant', async () => {
    const { socket, emit } = await connect();

    expect(await gateway.watch(socket, { watches: [{ area: 'invoices' }, { area: 'unknown' }, null] })).toEqual({
      areas: ['invoices'],
    });
    await change('foreign');
    await change('own', 'other');
    await change('own');

    expect(emit.mock.calls).toEqual([['changed', { changes: [{ area: 'invoices', id: 'own', action: 'updated' }] }]]);
  });

  it('refuses an area that the access token has no scope for', async () => {
    current = viewer({ hasScope: () => false });

    const { socket } = await connect();

    expect(await gateway.watch(socket, { watches: [{ area: 'invoices' }] })).toEqual({ areas: [] });
  });

  it('follows a new role, and ends the connection after a sign-out', async () => {
    const { socket, emit, disconnect } = await connect();

    await gateway.watch(socket, { watches: [{ area: 'invoices' }] });
    current = viewer({ roles: ['admin'] });
    receive({ kind: 'recheck', scopeKey: 'acme', userId: 'anna' });
    await settle();
    await change('foreign');
    expect(emit).toHaveBeenCalledTimes(1);

    current = null;
    receive({ kind: 'recheck', scopeKey: 'acme', userId: 'anna' });
    await settle();
    expect(disconnect).toHaveBeenCalledWith(true);
    await change('own');
    expect(emit).toHaveBeenCalledTimes(1);
  });
});
