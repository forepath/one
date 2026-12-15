import { NodeAgentGateway } from './node-agent.gateway';

type Middleware = (socket: unknown, next: (error?: Error) => void) => Promise<void>;

/** The billing module may be registered twice on one namespace: only one gateway instance may handle a socket. */
describe('NodeAgentGateway', () => {
  const tenants = process.env['TENANTS'];

  beforeAll(() => {
    process.env['TENANTS'] = 'decabill';
  });

  afterAll(() => {
    if (tenants === undefined) delete process.env['TENANTS'];
    else process.env['TENANTS'] = tenants;
  });

  function setup() {
    const sessions = {
      authenticate: jest.fn(async () => ({
        agent: { id: 'agent-1' },
        tenantId: 'decabill',
        identityKey: 'k',
        nonce: 'n',
      })),
      open: jest.fn(async () => undefined),
      handleFrame: jest.fn(async () => undefined),
      close: jest.fn(async () => undefined),
    };
    const middlewares: Middleware[] = [];
    const server = { use: (fn: Middleware) => middlewares.push(fn) };
    const first = new NodeAgentGateway(sessions as never);
    const second = new NodeAgentGateway(sessions as never);

    first.afterInit(server as never);
    second.afterInit(server as never);
    const socket = {
      id: 's1',
      data: undefined as unknown,
      handshake: { headers: { 'x-tenant': 'decabill' }, auth: {} },
      emit: jest.fn(),
      disconnect: jest.fn(),
    };

    return { sessions, middlewares, first, second, socket };
  }

  it('authenticates, opens and decrypts once even with two registrations', async () => {
    const t = setup();
    const errors: unknown[] = [];

    for (const middleware of t.middlewares) {
      await middleware(t.socket, (error) => errors.push(error));
    }

    expect(errors).toEqual([undefined, undefined]);
    expect(t.sessions.authenticate).toHaveBeenCalledTimes(1);

    await t.first.handleConnection(t.socket as never);
    await t.second.handleConnection(t.socket as never);
    expect(t.sessions.open).toHaveBeenCalledTimes(1);

    await t.first.onFrame(t.socket as never, { s: 0 });
    await t.second.onFrame(t.socket as never, { s: 0 });
    expect(t.sessions.handleFrame).toHaveBeenCalledTimes(1);

    await t.first.handleDisconnect(t.socket as never);
    await t.second.handleDisconnect(t.socket as never);
    expect(t.sessions.close).toHaveBeenCalledTimes(1);
  });

  it('refuses sockets that did not authenticate', async () => {
    const t = setup();

    t.sessions.authenticate.mockResolvedValueOnce(null as never);
    const errors: Array<Error | undefined> = [];

    await t.middlewares[0](t.socket, (error) => errors.push(error));
    expect(errors[0]?.message).toBe('Unauthorized');
    await t.first.handleConnection(t.socket as never);
    expect(t.socket.disconnect).toHaveBeenCalled();
    expect(t.sessions.open).not.toHaveBeenCalled();
  });
});
