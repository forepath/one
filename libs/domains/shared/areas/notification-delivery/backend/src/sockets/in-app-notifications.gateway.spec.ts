import type { InAppNotificationBusMessage, InAppNotificationViewer } from '@forepath/notification-delivery-api';

import { IN_APP_NOTIFICATION_EVENT, IN_APP_NOTIFICATION_STATE_EVENT } from '../constants/in-app-notification.constants';
import type { InAppNotificationBusService } from '../services/in-app-notification-bus.service';

import { InAppNotificationsGateway } from './in-app-notifications.gateway';

const NOTICE_ID = '33333333-3333-4333-8333-333333333333';

describe('InAppNotificationsGateway', () => {
  let handler: ((message: InAppNotificationBusMessage) => void) | null;
  const bus = {
    subscribe: jest.fn((h: (message: InAppNotificationBusMessage) => void) => {
      handler = h;

      return () => (handler = null);
    }),
  } as unknown as InAppNotificationBusService;
  const emit = jest.fn();
  let server: { use: jest.Mock; to: jest.Mock };

  function fakeSocket(id: string) {
    return {
      id,
      data: {},
      join: jest.fn(),
      leave: jest.fn(),
      disconnect: jest.fn(),
      handshake: {},
    };
  }

  const find = jest.fn();
  let gateway: InAppNotificationsGateway;

  async function connect(
    id: string,
    { viewer, revalidate }: { viewer: InAppNotificationViewer; revalidate: jest.Mock },
  ) {
    const socket = fakeSocket(id);

    find.mockResolvedValueOnce(viewer);
    await server.use.mock.calls[0][0](socket, jest.fn());
    await gateway.handleConnection(socket as never);
    find.mockImplementation(revalidate);

    return socket;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    find.mockReset();
    server = { use: jest.fn(), to: jest.fn(() => ({ emit })) };
    gateway = new InAppNotificationsGateway(bus, { find });
    gateway.afterInit(server as never);
  });

  afterEach(() => gateway.onModuleDestroy());

  it('rejects handshakes without a viewer', async () => {
    const middleware = server.use.mock.calls[0][0] as (socket: unknown, next: (error?: Error) => void) => Promise<void>;
    const next = jest.fn();

    find.mockResolvedValueOnce(null);
    await middleware(fakeSocket('s1'), next);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ message: 'Unauthorized' }));

    find.mockRejectedValueOnce(new Error('boom'));
    await middleware(fakeSocket('s1'), next);
    expect(next).toHaveBeenLastCalledWith(expect.objectContaining({ message: 'Unauthorized' }));
  });

  it('joins the scoped user room plus the viewer rooms server-side', async () => {
    const socket = await connect('s1', {
      viewer: { userId: 'u1', scopeKey: 't1', rooms: ['staff:customer-events'] },
      revalidate: jest.fn(),
    });

    expect(socket.join.mock.calls.map(([room]) => room)).toEqual(['t1::user:u1', 't1::staff:customer-events']);
  });

  it('disconnects sockets without auth data', () => {
    const socket = fakeSocket('s1');

    gateway.handleConnection(socket as never);
    expect(socket.disconnect).toHaveBeenCalledWith(true);
  });

  it('emits bus events to the scoped rooms only (re-sanitized, original id kept)', () => {
    const event = {
      id: 'e1',
      type: 'antivirus_threat.detected',
      severity: 'danger',
      occurredAt: '2026-12-21T10:00:00.000Z',
      params: { infected: 2, nested: { x: 1 } },
      source: 'platform',
    };

    handler?.({ kind: 'event', scopeKey: 't1', rooms: ['user:u1', 'profile:p1', 5 as never], event: event as never });

    expect(server.to).toHaveBeenCalledWith(['t1::user:u1', 't1::profile:p1']);
    expect(emit).toHaveBeenCalledWith(
      IN_APP_NOTIFICATION_EVENT,
      expect.objectContaining({ id: 'e1', type: 'antivirus_threat.detected', params: { infected: 2 } }),
    );
  });

  it('emits an event once per server even with several gateway instances', () => {
    const second = new InAppNotificationsGateway(bus, { find });

    second.afterInit(server as never);
    const event = {
      id: 'dup-1',
      type: 'a.b',
      severity: 'info',
      occurredAt: '2026-12-21T10:00:00.000Z',
      params: {},
      source: 'platform',
    };

    // Both gateways (and a repeated bus delivery) see the same message.
    handler?.({ kind: 'event', scopeKey: 't1', rooms: ['user:u1'], event: event as never });
    handler?.({ kind: 'event', scopeKey: 't1', rooms: ['user:u1'], event: event as never });

    expect(emit).toHaveBeenCalledTimes(1);
    second.onModuleDestroy();
  });

  it('drops malformed bus messages', () => {
    handler?.({ kind: 'event', scopeKey: 't1', rooms: ['user:u1'], event: { id: 'e1' } as never });
    handler?.({
      kind: 'event',
      scopeKey: 't1',
      rooms: [],
      event: { id: 'e1', type: 'a.b', severity: 'info' } as never,
    });
    handler?.({
      kind: 'event',
      scopeKey: 7 as never,
      rooms: ['user:u1'],
      event: { id: 'e1', type: 'a.b', severity: 'info' } as never,
    });
    handler?.({
      kind: 'event',
      scopeKey: 't1',
      rooms: ['user:u1'],
      event: { id: 'e1', type: 'a.b', severity: 'info', params: { big: 'x'.repeat(20_000) } } as never,
    });

    expect(emit).not.toHaveBeenCalled();
  });

  it('caps the sockets per user (oldest are disconnected)', async () => {
    const sockets = await Promise.all(
      Array.from({ length: 22 }, (_, index) =>
        connect(`s${index}`, { viewer: { userId: 'u1', scopeKey: 't1', rooms: [] }, revalidate: jest.fn() }),
      ),
    );

    expect(sockets.filter((socket) => socket.disconnect.mock.calls.length > 0).map((socket) => socket.id)).toEqual([
      's0',
      's1',
    ]);
  });

  it('ends sessions whose checks fail repeatedly', async () => {
    const revalidate = jest.fn().mockRejectedValue(new Error('db down'));
    const socket = await connect('s1', { viewer: { userId: 'u1', scopeKey: 't1', rooms: [] }, revalidate });

    for (let attempt = 0; attempt < 3; attempt += 1) {
      handler?.({ kind: 'refresh', scopeKey: 't1', userId: 'u1' });
      await new Promise((resolve) => setImmediate(resolve));
    }

    expect(socket.disconnect).toHaveBeenCalledWith(true);
  });

  it('recomputes rooms on refresh and disconnects lost sessions', async () => {
    const revalidate = jest
      .fn()
      .mockResolvedValueOnce({ userId: 'u1', scopeKey: 't1', rooms: [] })
      .mockResolvedValueOnce(null);
    const socket = await connect('s1', {
      viewer: { userId: 'u1', scopeKey: 't1', rooms: ['staff:customer-events'] },
      revalidate,
    });

    handler?.({ kind: 'refresh', scopeKey: 't1', userId: 'u1' });
    await new Promise((resolve) => setImmediate(resolve));

    expect(socket.leave).toHaveBeenCalledWith('t1::staff:customer-events');

    // Another tenant's refresh does not touch the session.
    handler?.({ kind: 'refresh', scopeKey: 't2', userId: 'u1' });
    expect(revalidate).toHaveBeenCalledTimes(1);

    handler?.({ kind: 'refresh', scopeKey: 't1', userId: 'u1' });
    await new Promise((resolve) => setImmediate(resolve));
    expect(socket.disconnect).toHaveBeenCalledWith(true);
  });
});

describe('state changes', () => {
  it('pushes state changes to the user room only and drops malformed ones', () => {
    let handler: ((message: unknown) => void) | null = null;
    const bus = {
      subscribe: jest.fn((h: (message: unknown) => void) => {
        handler = h;

        return () => undefined;
      }),
    } as unknown as InAppNotificationBusService;
    const emit = jest.fn();
    const server = { use: jest.fn(), to: jest.fn(() => ({ emit })) };
    const gateway = new InAppNotificationsGateway(bus, { find: jest.fn() });

    gateway.afterInit(server as never);
    handler!({ kind: 'state', scopeKey: 't1', userId: 'u1', state: { action: 'read', ids: [NOTICE_ID] } });
    handler!({ kind: 'state', scopeKey: 't1', userId: 'u1', state: { action: 'explode' } });
    handler!({ kind: 'state', scopeKey: 't1', userId: 'u1', state: { action: 'resolved' } });
    handler!({ kind: 'state', scopeKey: 't1', userId: 'u1', state: { action: 'resolved', ids: [] } });
    handler!({ kind: 'state', scopeKey: 't1', userId: 'u1', state: { action: 'removed', ids: ['a'] } });
    handler!({ kind: 'state', scopeKey: 't1', state: { action: 'cleared' } });
    handler!({ kind: 'state', scopeKey: 't1', userId: 'u1', state: { action: 'read', ids: [{}] } });

    expect(server.to).toHaveBeenCalledTimes(1);
    expect(server.to).toHaveBeenCalledWith('t1::user:u1');
    expect(emit).toHaveBeenCalledWith(IN_APP_NOTIFICATION_STATE_EVENT, { action: 'read', ids: [NOTICE_ID] });
    gateway.onModuleDestroy();
  });

  it('relays a state message once when several gateway instances share the namespace server', () => {
    const handlers: Array<(message: unknown) => void> = [];
    const bus = {
      subscribe: jest.fn((h: (message: unknown) => void) => {
        handlers.push(h);

        return () => undefined;
      }),
    } as unknown as InAppNotificationBusService;
    const emit = jest.fn();
    const server = { use: jest.fn(), to: jest.fn(() => ({ emit })) };
    const first = new InAppNotificationsGateway(bus, { find: jest.fn() });
    const second = new InAppNotificationsGateway(bus, { find: jest.fn() });

    first.afterInit(server as never);
    second.afterInit(server as never);

    const message = { kind: 'state', scopeKey: 't1', userId: 'u1', state: { action: 'resolved', ids: [NOTICE_ID] } };

    for (const handler of handlers) {
      handler(message);
    }

    expect(emit).toHaveBeenCalledTimes(1);
    // A new message (another bus delivery) is relayed again.
    handlers[0]({ ...message });
    expect(emit).toHaveBeenCalledTimes(2);
    first.onModuleDestroy();
    second.onModuleDestroy();
  });
});
