import { InAppNotificationBusService } from './in-app-notification-bus.service';
import { InAppNotificationRelayService } from './in-app-notification-relay.service';
import { IN_APP_NOTIFICATION_EVENT } from './in-app-notification.constants';
import { InAppNotificationGatewayBase } from './in-app-notification.gateway.base';
import type { InAppNotificationBusMessage, InAppNotificationSocketAuthResult } from './in-app-notification.types';
import {
  inAppUserRoom,
  sanitizeInAppNotificationDraft,
  sanitizeInAppParams,
  sanitizeInAppText,
  scopedInAppRoom,
} from './in-app-notification.utils';

describe('in-app notification utils', () => {
  it('keeps primitive params only and caps strings', () => {
    const params = sanitizeInAppParams({
      name: 'srv-1',
      count: 3,
      ok: true,
      none: null,
      nan: Number.NaN,
      nested: { a: 1 },
      list: [1, 2],
      fn: () => 1,
      at: new Date('2026-12-21T10:00:00.000Z'),
      'bad key': 'x',
      long: 'x'.repeat(500),
    });

    expect(params).toEqual({
      name: 'srv-1',
      count: 3,
      ok: true,
      none: null,
      at: '2026-12-21T10:00:00.000Z',
      long: `${'x'.repeat(199)}…`,
    });
  });

  it('strips control and bidi characters from texts', () => {
    expect(sanitizeInAppText('a\u0000b\u202ec\n\nd', 50)).toBe('a b c d');
  });

  it('validates type and severity and sanitizes default messages', () => {
    expect(sanitizeInAppNotificationDraft({ type: 'Bad Type', severity: 'info' })).toBeNull();
    expect(sanitizeInAppNotificationDraft({ type: 'addon.notice', severity: 'fatal' as never })).toBeNull();

    const event = sanitizeInAppNotificationDraft({
      type: 'addon.notice',
      severity: 'warning',
      source: 'antivirus',
      params: { code: 'antivirus.signatures_outdated' },
      defaultMessage: { en: '<b>Signatures</b> outdated', de: '   ', fr: 'x' } as never,
    });

    expect(event).toMatchObject({
      type: 'addon.notice',
      severity: 'warning',
      source: 'antivirus',
      params: { code: 'antivirus.signatures_outdated' },
      // Plain text: markup is kept as text (the console never renders it as HTML).
      defaultMessage: { en: '<b>Signatures</b> outdated' },
    });
    expect(event?.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('scopes rooms per tenant', () => {
    expect(scopedInAppRoom('t1', inAppUserRoom('u1'))).toBe('t1::user:u1');
  });
});

describe('InAppNotificationRelayService', () => {
  const bus = { publish: jest.fn() } as unknown as InAppNotificationBusService & { publish: jest.Mock };
  let relay: InAppNotificationRelayService;

  beforeEach(() => {
    jest.clearAllMocks();
    relay = new InAppNotificationRelayService(bus);
  });

  it('publishes sanitized events to distinct rooms', () => {
    const event = relay.publish(
      { scopeKey: 't1', rooms: ['user:u1', 'user:u1', '', 'staff:customer-events'] },
      { type: 'antivirus_threat.detected', severity: 'danger', params: { infected: 2 } },
    );

    expect(event).not.toBeNull();
    expect(bus.publish).toHaveBeenCalledWith({
      kind: 'event',
      scopeKey: 't1',
      rooms: ['user:u1', 'staff:customer-events'],
      event,
    });
  });

  it('drops events without recipients or with invalid types', () => {
    expect(relay.publish({ scopeKey: 't1', rooms: [] }, { type: 'a.b', severity: 'info' })).toBeNull();
    expect(relay.publish({ scopeKey: '', rooms: ['x'] }, { type: 'a.b', severity: 'info' })).toBeNull();
    expect(relay.publish({ scopeKey: 't1', rooms: ['x'] }, { type: 'x', severity: 'info' })).toBeNull();
    expect(bus.publish).not.toHaveBeenCalled();
  });

  it('rate-limits per key', () => {
    const limit = { events: 2, windowMs: 60_000 };
    const send = () =>
      relay.publishLimited(
        'mod:item',
        { scopeKey: 't1', rooms: ['user:u1'] },
        { type: 'a.b', severity: 'info' },
        limit,
      );

    expect(send()).not.toBeNull();
    expect(send()).not.toBeNull();
    expect(send()).toBeNull();
    expect(bus.publish).toHaveBeenCalledTimes(2);
  });

  it('broadcasts room refreshes', () => {
    relay.refreshUser('t1', 'u1');

    expect(bus.publish).toHaveBeenCalledWith({ kind: 'refresh', scopeKey: 't1', userId: 'u1' });
  });
});

describe('InAppNotificationBusService (in-process)', () => {
  const previous = process.env['VALKEY_CACHE_ENABLED'];

  beforeAll(() => (process.env['VALKEY_CACHE_ENABLED'] = 'false'));
  afterAll(() => (process.env['VALKEY_CACHE_ENABLED'] = previous));

  it('delivers to subscribers asynchronously', async () => {
    const bus = new InAppNotificationBusService({ applicationId: 'test' });
    const received: InAppNotificationBusMessage[] = [];
    const stop = bus.subscribe((message) => received.push(message));

    bus.publish({ kind: 'refresh', scopeKey: 't1', userId: 'u1' });
    expect(received).toHaveLength(0);
    await new Promise((resolve) => setImmediate(resolve));
    expect(received).toEqual([{ kind: 'refresh', scopeKey: 't1', userId: 'u1' }]);
    stop();
    await bus.onModuleDestroy();
  });
});

class TestGateway extends InAppNotificationGatewayBase {
  readonly authenticateMock = jest.fn<Promise<InAppNotificationSocketAuthResult | null>, [unknown]>();

  constructor(bus: InAppNotificationBusService) {
    super(bus);
  }

  protected authenticate(socket: never): Promise<InAppNotificationSocketAuthResult | null> {
    return this.authenticateMock(socket);
  }
}

describe('InAppNotificationGatewayBase', () => {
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

  let gateway: TestGateway;

  async function connect(id: string, auth: InAppNotificationSocketAuthResult) {
    const socket = fakeSocket(id);

    gateway.authenticateMock.mockResolvedValueOnce(auth);
    await server.use.mock.calls[0][0](socket, jest.fn());
    await gateway.handleConnection(socket as never);

    return socket;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    server = { use: jest.fn(), to: jest.fn(() => ({ emit })) };
    gateway = new TestGateway(bus);
    gateway.afterInit(server as never);
  });

  afterEach(() => gateway.onModuleDestroy());

  it('rejects handshakes without a viewer', async () => {
    const middleware = server.use.mock.calls[0][0] as (socket: unknown, next: (error?: Error) => void) => Promise<void>;
    const next = jest.fn();

    gateway.authenticateMock.mockResolvedValueOnce(null);
    await middleware(fakeSocket('s1'), next);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ message: 'Unauthorized' }));

    gateway.authenticateMock.mockRejectedValueOnce(new Error('boom'));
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
    const second = new TestGateway(bus);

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
