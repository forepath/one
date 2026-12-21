import { InAppNotificationBusService } from './in-app-notification-bus.service';
import { InAppNotificationRelayService } from './in-app-notification-relay.service';
import { InAppNotificationStoreService } from './in-app-notification-store.service';
import { IN_APP_NOTIFICATION_STATE_EVENT } from './in-app-notification.constants';
import { InAppNotificationGatewayBase } from './in-app-notification.gateway.base';
import type { InAppNotificationEvent, InAppNotificationSocketAuthResult } from './in-app-notification.types';

const USER_1 = '11111111-1111-4111-8111-111111111111';
const USER_2 = '22222222-2222-4222-8222-222222222222';
const EVENT_ID = '33333333-3333-4333-8333-333333333333';
const event: InAppNotificationEvent = {
  id: EVENT_ID,
  type: 'antivirus_threat.detected',
  severity: 'danger',
  occurredAt: '2026-12-21T10:00:00.000Z',
  params: { infectedFiles: 1 },
  source: 'platform',
};

function insertBuilder() {
  const builder = {
    insert: jest.fn(() => builder),
    values: jest.fn(() => builder),
    orIgnore: jest.fn(() => builder),
    execute: jest.fn().mockResolvedValue(undefined),
  };

  return builder;
}

function setup(resolver: { resolveUserIds: jest.Mock } | null = { resolveUserIds: jest.fn() }) {
  const notificationInsert = insertBuilder();
  const recipientInsert = insertBuilder();
  const deleteBuilder = { delete: jest.fn(), where: jest.fn(), execute: jest.fn().mockResolvedValue(undefined) };

  deleteBuilder.delete.mockReturnValue(deleteBuilder);
  deleteBuilder.where.mockReturnValue(deleteBuilder);

  const listBuilder = {
    innerJoinAndSelect: jest.fn(),
    where: jest.fn(),
    andWhere: jest.fn(),
    orderBy: jest.fn(),
    addOrderBy: jest.fn(),
    limit: jest.fn(),
    getRawMany: jest.fn().mockResolvedValue([]),
  };

  for (const key of ['innerJoinAndSelect', 'where', 'andWhere', 'orderBy', 'addOrderBy', 'limit'] as const) {
    listBuilder[key].mockReturnValue(listBuilder);
  }

  const notifications = {
    createQueryBuilder: jest.fn().mockReturnValueOnce(notificationInsert).mockReturnValue(deleteBuilder),
    query: jest.fn().mockResolvedValue([[], 0]),
  };
  const recipients = {
    createQueryBuilder: jest.fn((alias?: string) => (alias ? listBuilder : recipientInsert)),
    query: jest.fn().mockResolvedValue(undefined),
    update: jest.fn().mockResolvedValue(undefined),
    delete: jest.fn().mockResolvedValue(undefined),
    count: jest.fn().mockResolvedValue(2),
    find: jest.fn().mockResolvedValue([]),
  };
  const bus = { publish: jest.fn() } as unknown as InAppNotificationBusService & { publish: jest.Mock };
  const store = new InAppNotificationStoreService(
    notifications as never,
    recipients as never,
    bus,
    (resolver ?? undefined) as never,
  );

  return { store, notifications, recipients, bus, notificationInsert, recipientInsert, listBuilder, deleteBuilder };
}

describe('InAppNotificationStoreService', () => {
  it('stores the event once and one recipient row per resolved user, then trims', async () => {
    const resolver = { resolveUserIds: jest.fn().mockResolvedValue([USER_1, USER_2, USER_1, 'not-a-uuid']) };
    const { store, notificationInsert, recipientInsert, recipients } = setup(resolver);

    expect(await store.store('t1', ['profile:p1', 'staff:customer-events'], event)).toBe(2);
    expect(resolver.resolveUserIds).toHaveBeenCalledWith('t1', ['profile:p1', 'staff:customer-events']);
    expect(notificationInsert.values).toHaveBeenCalledWith(
      expect.objectContaining({
        id: EVENT_ID,
        scopeKey: 't1',
        type: 'antivirus_threat.detected',
        defaultMessage: null,
      }),
    );
    expect(notificationInsert.orIgnore).toHaveBeenCalled();
    expect(recipientInsert.values).toHaveBeenCalledWith([
      expect.objectContaining({ notificationId: EVENT_ID, userId: USER_1, scopeKey: 't1', readAt: null }),
      expect.objectContaining({ notificationId: EVENT_ID, userId: USER_2 }),
    ]);
    // The per-user cap (default 500) is applied to every recipient.
    expect(recipients.query).toHaveBeenCalledTimes(2);
    expect(recipients.query.mock.calls[0][1]).toEqual(['t1', USER_1, 500]);
  });

  it('stores nothing without a resolver or recipients, and never throws', async () => {
    expect(await setup(null).store.store('t1', ['user:x'], event)).toBe(0);
    expect(setup(null).store.isEnabled()).toBe(false);

    const empty = setup({ resolveUserIds: jest.fn().mockResolvedValue([]) });

    expect(await empty.store.store('t1', ['user:x'], event)).toBe(0);
    expect(empty.notificationInsert.execute).not.toHaveBeenCalled();

    const failing = setup({ resolveUserIds: jest.fn().mockRejectedValue(new Error('db down')) });

    expect(await failing.store.store('t1', ['user:x'], event)).toBe(0);
  });

  it('lists a page newest first with the unread count and a cursor', async () => {
    const { store, listBuilder } = setup();

    listBuilder.getRawMany.mockResolvedValue([
      {
        n_id: EVENT_ID,
        n_type: 'invoice.issued',
        n_severity: 'info',
        n_occurred_at: new Date('2026-12-21T10:00:00.000Z'),
        n_params: { invoiceNumber: 'R-1' },
        n_source: 'platform',
        n_default_message: null,
        r_read_at: null,
      },
      { n_id: 'x', n_occurred_at: new Date(), n_params: {}, r_read_at: null },
    ]);

    const page = await store.list('t1', USER_1, { limit: 1, before: '2026-12-22T00:00:00.000Z' });

    expect(listBuilder.where).toHaveBeenCalledWith('r.scope_key = :scopeKey AND r.user_id = :userId', {
      scopeKey: 't1',
      userId: USER_1,
    });
    expect(listBuilder.andWhere).toHaveBeenCalledWith('r.occurred_at < :before', expect.anything());
    expect(listBuilder.limit).toHaveBeenCalledWith(2);
    expect(page).toEqual({
      items: [
        {
          id: EVENT_ID,
          type: 'invoice.issued',
          severity: 'info',
          occurredAt: '2026-12-21T10:00:00.000Z',
          params: { invoiceNumber: 'R-1' },
          source: 'platform',
          readAt: null,
          resolvedAt: null,
        },
      ],
      unreadCount: 2,
      nextBefore: '2026-12-21T10:00:00.000Z',
    });
  });

  it('caps the page size', async () => {
    const { store, listBuilder } = setup();

    await store.list('t1', USER_1, { limit: 10_000 });
    expect(listBuilder.limit).toHaveBeenCalledWith(201);
  });

  it('marks read, removes and clears only the own rows and syncs the other sockets', async () => {
    const { store, recipients, bus } = setup();

    await store.markRead('t1', USER_1, { ids: [EVENT_ID, 'bad', 5] });
    expect(recipients.update.mock.calls[0][0]).toEqual(expect.objectContaining({ scopeKey: 't1', userId: USER_1 }));
    expect(bus.publish).toHaveBeenLastCalledWith({
      kind: 'state',
      scopeKey: 't1',
      userId: USER_1,
      state: { action: 'read', ids: [EVENT_ID] },
    });

    await store.markRead('t1', USER_1, { ids: ['bad'] });
    expect(recipients.update).toHaveBeenCalledTimes(1);

    await store.markRead('t1', USER_1, { all: true });
    expect(bus.publish).toHaveBeenLastCalledWith(expect.objectContaining({ state: { action: 'read_all' } }));

    await store.remove('t1', USER_1, [EVENT_ID]);
    expect(recipients.delete).toHaveBeenLastCalledWith(expect.objectContaining({ scopeKey: 't1', userId: USER_1 }));
    expect(bus.publish).toHaveBeenLastCalledWith(
      expect.objectContaining({ state: { action: 'removed', ids: [EVENT_ID] } }),
    );

    await store.clear('t1', USER_1);
    expect(recipients.delete).toHaveBeenLastCalledWith({ scopeKey: 't1', userId: USER_1 });
    expect(bus.publish).toHaveBeenLastCalledWith(expect.objectContaining({ state: { action: 'cleared' } }));
  });

  it('resolves open notifications by key, marks them read and syncs every recipient', async () => {
    const { store, notifications, recipients, bus } = setup();

    notifications.query.mockResolvedValueOnce(undefined).mockResolvedValueOnce([[{ id: EVENT_ID }], 1]);
    recipients.find.mockResolvedValueOnce([
      { userId: USER_1, notificationId: EVENT_ID },
      { userId: USER_2, notificationId: EVENT_ID },
    ]);

    const at = new Date('2026-12-21T11:00:00.000Z');

    expect(await store.resolve('t1', 'antivirus_threat:item-1', at)).toBe(1);
    // The resolution is recorded first (late problems), then open notifications up to `at` are resolved.
    expect(notifications.query.mock.calls[0][0]).toContain('INSERT INTO in_app_notification_resolutions');
    expect(notifications.query.mock.calls[0][1]).toEqual(['t1', 'antivirus_threat:item-1', at]);
    expect(notifications.query.mock.calls[1][0]).toContain('occurred_at <= $3');
    expect(notifications.query.mock.calls[1][1]).toEqual(['t1', 'antivirus_threat:item-1', at]);
    expect(recipients.update).toHaveBeenCalledWith(expect.objectContaining({ scopeKey: 't1' }), {
      readAt: expect.any(Date),
    });
    expect(bus.publish.mock.calls.map(([message]) => message)).toEqual([
      { kind: 'state', scopeKey: 't1', userId: USER_1, state: { action: 'resolved', ids: [EVENT_ID] } },
      { kind: 'state', scopeKey: 't1', userId: USER_2, state: { action: 'resolved', ids: [EVENT_ID] } },
    ]);

    // Nothing open: no sync.
    bus.publish.mockClear();
    expect(await store.resolve('t1', 'antivirus_threat:item-1')).toBe(0);
    expect(bus.publish).not.toHaveBeenCalled();
  });

  it('stores a problem resolved when its resolution came first (concurrent relays)', async () => {
    const resolver = { resolveUserIds: jest.fn().mockResolvedValue([USER_1]) };
    const { store, notifications, recipients, bus } = setup(resolver);

    notifications.query.mockResolvedValueOnce([[{ id: EVENT_ID }], 1]);
    recipients.find.mockResolvedValueOnce([{ userId: USER_1, notificationId: EVENT_ID }]);

    expect(await store.store('t1', ['user:u1'], { ...event, resolveKey: 'antivirus_threat:item-1' })).toBe(1);
    expect(notifications.query.mock.calls[0][0]).toContain('FROM in_app_notification_resolutions');
    expect(notifications.query.mock.calls[0][1]).toEqual([
      't1',
      'antivirus_threat:item-1',
      EVENT_ID,
      new Date(event.occurredAt),
    ]);
    expect(recipients.update).toHaveBeenCalledWith(expect.objectContaining({ scopeKey: 't1' }), {
      readAt: expect.any(Date),
    });
    expect(bus.publish).toHaveBeenCalledWith({
      kind: 'state',
      scopeKey: 't1',
      userId: USER_1,
      state: { action: 'resolved', ids: [EVENT_ID] },
    });
  });

  it('keeps a problem without an earlier resolution open', async () => {
    const resolver = { resolveUserIds: jest.fn().mockResolvedValue([USER_1]) };
    const { store, notifications, bus } = setup(resolver);

    expect(await store.store('t1', ['user:u1'], { ...event, resolveKey: 'antivirus_threat:item-1' })).toBe(1);
    expect(notifications.query).toHaveBeenCalledTimes(1);
    expect(bus.publish).not.toHaveBeenCalled();
  });

  it('cleans up recipients past the retention and orphaned events', async () => {
    const { store, recipients, deleteBuilder, notifications } = setup();

    notifications.createQueryBuilder.mockReset().mockReturnValue(deleteBuilder);
    await store.cleanup(new Date('2026-12-31T00:00:00.000Z'));
    expect(recipients.delete).toHaveBeenCalledWith({ occurredAt: expect.anything() });
    expect(deleteBuilder.where).toHaveBeenCalledWith(expect.stringContaining('NOT EXISTS'));
    expect(notifications.query).toHaveBeenCalledWith(
      expect.stringContaining('DELETE FROM in_app_notification_resolutions'),
      [expect.any(Date)],
    );
  });
});

describe('InAppNotificationRelayService resolution', () => {
  it('resolves by key and sends the recovery only when something was open', async () => {
    const bus = { publish: jest.fn() } as unknown as InAppNotificationBusService & { publish: jest.Mock };
    const store = { store: jest.fn(), resolve: jest.fn().mockResolvedValueOnce(2).mockResolvedValueOnce(0) };
    const relay = new InAppNotificationRelayService(bus, store as never);
    const recovery = {
      audience: { scopeKey: 't1', rooms: ['user:u1'] },
      draft: { type: 'addon.notice', severity: 'success' as const },
    };

    expect(await relay.resolve('t1', 'antivirus.daemon_inactive:item-1', recovery)).toBe(2);
    expect(bus.publish).toHaveBeenCalledTimes(1);
    expect(await relay.resolve('t1', 'antivirus.daemon_inactive:item-1', recovery)).toBe(0);
    expect(bus.publish).toHaveBeenCalledTimes(1);
    expect(await relay.resolve('t1', 'Bad Key!', recovery)).toBe(0);
    expect(store.resolve).toHaveBeenCalledTimes(2);
  });

  it('waits for problems of the same key still being stored before resolving', async () => {
    const bus = { publish: jest.fn() } as unknown as InAppNotificationBusService & { publish: jest.Mock };
    let finishStore: (count: number) => void = () => undefined;
    const order: string[] = [];
    const store = {
      store: jest.fn(
        () =>
          new Promise<number>((done) => {
            finishStore = (count) => {
              order.push('stored');
              done(count);
            };
          }),
      ),
      resolve: jest.fn(async () => {
        order.push('resolved');

        return 1;
      }),
    };
    const relay = new InAppNotificationRelayService(bus, store as never);

    relay.publish({ scopeKey: 't1', rooms: ['user:u1'] }, { type: 'a.b', severity: 'danger', resolveKey: 'a.b:i-1' });

    const resolving = relay.resolve('t1', 'a.b:i-1', {
      audience: { scopeKey: 't1', rooms: ['user:u1'] },
      draft: { type: 'a.b.resolved', severity: 'success' },
    });

    await Promise.resolve();
    expect(store.resolve).not.toHaveBeenCalled();
    finishStore(1);
    expect(await resolving).toBe(1);
    expect(order).toEqual(['stored', 'resolved']);
    // Problem + recovery.
    expect(bus.publish).toHaveBeenCalledTimes(2);
  });

  it('keeps a valid resolve key on published events', () => {
    const bus = { publish: jest.fn() } as unknown as InAppNotificationBusService;
    const relay = new InAppNotificationRelayService(bus, { store: jest.fn() } as never);

    expect(
      relay.publish({ scopeKey: 't1', rooms: ['user:u1'] }, { type: 'a.b', severity: 'danger', resolveKey: 'a.b:i-1' })
        ?.resolveKey,
    ).toBe('a.b:i-1');
    expect(
      relay.publish({ scopeKey: 't1', rooms: ['user:u1'] }, { type: 'a.b', severity: 'danger', resolveKey: 'A.B:I-1' })
        ?.resolveKey,
    ).toBe('a.b:i-1');
    expect(
      relay.publish({ scopeKey: 't1', rooms: ['user:u1'] }, { type: 'a.b', severity: 'danger', resolveKey: 'NO WAY' })
        ?.resolveKey,
    ).toBeUndefined();
  });
});

describe('InAppNotificationRelayService with a store', () => {
  it('stores published events next to the live delivery', () => {
    const bus = { publish: jest.fn() } as unknown as InAppNotificationBusService;
    const store = { store: jest.fn().mockResolvedValue(1) } as unknown as InAppNotificationStoreService & {
      store: jest.Mock;
    };
    const relay = new InAppNotificationRelayService(bus, store);
    const sent = relay.publish({ scopeKey: 't1', rooms: ['user:u1'] }, { type: 'a.b', severity: 'info' });

    expect(store.store).toHaveBeenCalledWith('t1', ['user:u1'], sent);
  });
});

class TestGateway extends InAppNotificationGatewayBase {
  constructor(bus: InAppNotificationBusService) {
    super(bus);
  }

  protected authenticate(): Promise<InAppNotificationSocketAuthResult | null> {
    return Promise.resolve(null);
  }
}

describe('InAppNotificationGatewayBase state sync', () => {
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
    const gateway = new TestGateway(bus);

    gateway.afterInit(server as never);
    handler!({ kind: 'state', scopeKey: 't1', userId: 'u1', state: { action: 'read', ids: [EVENT_ID] } });
    handler!({ kind: 'state', scopeKey: 't1', userId: 'u1', state: { action: 'explode' } });
    handler!({ kind: 'state', scopeKey: 't1', userId: 'u1', state: { action: 'resolved' } });
    handler!({ kind: 'state', scopeKey: 't1', userId: 'u1', state: { action: 'resolved', ids: [] } });
    handler!({ kind: 'state', scopeKey: 't1', userId: 'u1', state: { action: 'removed', ids: ['a'] } });
    handler!({ kind: 'state', scopeKey: 't1', state: { action: 'cleared' } });
    handler!({ kind: 'state', scopeKey: 't1', userId: 'u1', state: { action: 'read', ids: [{}] } });

    expect(server.to).toHaveBeenCalledTimes(1);
    expect(server.to).toHaveBeenCalledWith('t1::user:u1');
    expect(emit).toHaveBeenCalledWith(IN_APP_NOTIFICATION_STATE_EVENT, { action: 'read', ids: [EVENT_ID] });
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
    const first = new TestGateway(bus);
    const second = new TestGateway(bus);

    first.afterInit(server as never);
    second.afterInit(server as never);

    const message = { kind: 'state', scopeKey: 't1', userId: 'u1', state: { action: 'resolved', ids: [EVENT_ID] } };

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
