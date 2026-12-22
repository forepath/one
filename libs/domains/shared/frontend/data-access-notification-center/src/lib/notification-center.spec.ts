import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { provideMockActions } from '@ngrx/effects/testing';
import { Action, Store } from '@ngrx/store';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { firstValueFrom, of, ReplaySubject, Subject, toArray } from 'rxjs';

import { NotifyService } from './services/notify.service';
import {
  desktopNotificationPermissionChanged,
  disconnectNotificationCenter,
  markAllNotificationsRead,
  notificationAdded,
  notificationToastDismissed,
  removeNotification,
  serverNotificationReceived,
  setDesktopNotificationsEnabled,
  setNotificationCenterPanelOpen,
} from './state/notification-center/notification-center.actions';
import { connectNotificationCenter } from './state/notification-center/notification-center.actions';
import {
  connectNotificationCenter$,
  renderServerNotification$,
  resetNotificationCenterSocketForTests,
  showDesktopNotification$,
} from './state/notification-center/notification-center.effects';
import {
  createInitialNotificationCenterState,
  NOTIFICATION_CENTER_FEATURE_KEY,
  NOTIFICATION_CENTER_MAX_ENTRIES,
  notificationCenterReducer,
  type NotificationCenterState,
} from './state/notification-center/notification-center.reducer';
import {
  selectNotificationUnreadCount,
  selectQueuedNotificationToastCount,
  selectVisibleNotificationToasts,
} from './state/notification-center/notification-center.selectors';
import {
  NOTIFICATION_CENTER_ENVIRONMENT,
  NOTIFICATION_CENTER_SOCKET_AUTH,
  NOTIFICATION_EVENT_RENDERER,
} from './tokens/notification-center-environment';
import type { NotificationEntry, ServerNotificationEvent } from './types/notification-center.types';
import { buildNotificationEntry, notificationErrorMessage } from './utils/notification-entry.utils';

type Handler = (...args: unknown[]) => void;

const sockets: Array<{ handlers: Record<string, Handler>; options: Record<string, unknown>; disconnect: jest.Mock }> =
  [];

jest.mock('socket.io-client', () => ({
  io: jest.fn((_url: string, options: Record<string, unknown>) => {
    const socket = {
      connected: false,
      handlers: {} as Record<string, Handler>,
      options,
      on: jest.fn((event: string, handler: Handler) => (socket.handlers[event] = handler)),
      removeAllListeners: jest.fn(),
      disconnect: jest.fn(),
      io: { on: jest.fn(), removeAllListeners: jest.fn() },
    };

    sockets.push(socket);

    return socket;
  }),
}));

function entry(partial: Partial<NotificationEntry> = {}): NotificationEntry {
  return { ...buildNotificationEntry({ severity: 'success', message: 'Saved' }), ...partial };
}

function reduce(actions: Action[], state = createInitialNotificationCenterState()): NotificationCenterState {
  return actions.reduce((current, action) => notificationCenterReducer(current, action), state);
}

describe('notification entries', () => {
  it('applies defaults per severity', () => {
    expect(buildNotificationEntry({ severity: 'danger', message: ' Failed ' })).toMatchObject({
      message: 'Failed',
      source: 'app',
      toastTimeoutMs: 0,
      desktop: false,
      dedupeKey: 'danger||Failed',
    });
    expect(buildNotificationEntry({ severity: 'success', message: 'ok' }).toastTimeoutMs).toBe(5_000);
    expect(buildNotificationEntry({ severity: 'info', message: 'ok', timeoutMs: -1 }).toastTimeoutMs).toBe(0);
  });

  it('extracts user-facing error messages', () => {
    expect(notificationErrorMessage(new HttpErrorResponse({ status: 400, error: { message: ['a', 'b'] } }), 'fb')).toBe(
      'a, b',
    );
    expect(notificationErrorMessage(new HttpErrorResponse({ status: 409, error: { message: 'Taken' } }))).toBe('Taken');
    expect(notificationErrorMessage(new Error('boom'))).toBe('boom');
    expect(notificationErrorMessage('  ', 'fb')).toBe('fb');
    expect(notificationErrorMessage({}, 'fb')).toBe('fb');
  });
});

describe('notificationCenterReducer', () => {
  it('adds entries newest first and queues toasts', () => {
    const first = entry({ message: 'one', dedupeKey: '1' });
    const second = entry({ message: 'two', dedupeKey: '2' });
    const state = reduce([
      notificationAdded({ entry: first, toast: true }),
      notificationAdded({ entry: second, toast: false }),
    ]);

    expect(state.entries.map((e) => e.message)).toEqual(['two', 'one']);
    expect(state.toasts).toEqual([first.id]);
  });

  it('merges identical notifications in quick succession', () => {
    const first = entry({ occurredAt: '2026-12-21T10:00:00.000Z' });
    const again = entry({ occurredAt: '2026-12-21T10:00:05.000Z' });
    const later = entry({ occurredAt: '2026-12-21T10:01:00.000Z' });
    const state = reduce([
      notificationAdded({ entry: first, toast: true }),
      notificationAdded({ entry: again, toast: true }),
    ]);

    expect(state.entries).toHaveLength(1);
    expect(state.entries[0]).toMatchObject({ id: first.id, count: 2 });
    expect(state.toasts).toEqual([first.id]);
    expect(reduce([notificationAdded({ entry: later, toast: true })], state).entries).toHaveLength(2);
  });

  it('ignores a server event received twice', () => {
    const state = reduce([
      notificationAdded({ entry: entry({ eventId: 'e1', dedupeKey: 'a' }), toast: true }),
      notificationAdded({ entry: entry({ eventId: 'e1', dedupeKey: 'b' }), toast: true }),
    ]);

    expect(state.entries).toHaveLength(1);
  });

  it('caps the history and drops toasts of removed entries', () => {
    const actions = Array.from({ length: NOTIFICATION_CENTER_MAX_ENTRIES + 5 }, (_, index) =>
      notificationAdded({ entry: entry({ dedupeKey: String(index) }), toast: true }),
    );
    const state = reduce(actions);

    expect(state.entries).toHaveLength(NOTIFICATION_CENTER_MAX_ENTRIES);
    expect(state.toasts).toHaveLength(NOTIFICATION_CENTER_MAX_ENTRIES);
  });

  it('tracks read state; entries added while the panel is open are read', () => {
    const unread = entry({ dedupeKey: 'x' });
    let state = reduce([notificationAdded({ entry: unread, toast: true })]);
    const root = { [NOTIFICATION_CENTER_FEATURE_KEY]: state };

    expect(selectNotificationUnreadCount(root)).toBe(1);
    state = reduce([markAllNotificationsRead()], state);
    expect(state.entries[0].read).toBe(true);

    state = reduce(
      [
        setNotificationCenterPanelOpen({ open: true }),
        notificationAdded({ entry: entry({ dedupeKey: 'y' }), toast: true }),
      ],
      state,
    );
    expect(state.entries[0].read).toBe(true);
  });

  it('dismisses toasts, removes entries and forgets everything on sign-out', () => {
    const one = entry({ dedupeKey: '1' });
    const two = entry({ dedupeKey: '2' });
    let state = reduce([
      notificationAdded({ entry: one, toast: true }),
      notificationAdded({ entry: two, toast: true }),
    ]);

    state = reduce([notificationToastDismissed({ id: one.id })], state);
    expect(state.toasts).toEqual([two.id]);
    state = reduce([removeNotification({ id: two.id })], state);
    expect(state.entries.map((e) => e.id)).toEqual([one.id]);
    expect(state.toasts).toEqual([]);
    state = reduce([setNotificationCenterPanelOpen({ open: true }), disconnectNotificationCenter()], state);
    expect(state).toMatchObject({ entries: [], toasts: [], panelOpen: false, connection: 'idle' });
  });

  it('shows at most four toasts at once', () => {
    const actions = Array.from({ length: 6 }, (_, index) =>
      notificationAdded({ entry: entry({ dedupeKey: String(index), message: String(index) }), toast: true }),
    );
    const root = { [NOTIFICATION_CENTER_FEATURE_KEY]: reduce(actions) };

    expect(selectVisibleNotificationToasts(root).map((e) => e.message)).toEqual(['0', '1', '2', '3']);
    expect(selectQueuedNotificationToastCount(root)).toBe(2);
  });

  it('enables OS notifications only with permission', () => {
    let state = reduce([desktopNotificationPermissionChanged({ permission: 'granted', enable: true })]);

    expect(state.desktopEnabled).toBe(true);
    state = reduce([desktopNotificationPermissionChanged({ permission: 'denied' })], state);
    expect(state.desktopEnabled).toBe(false);
    // Without a Notification API (jsdom) enabling is refused.
    expect(reduce([setDesktopNotificationsEnabled({ enabled: true })]).desktopEnabled).toBe(false);
  });
});

describe('NotifyService', () => {
  it('dispatches entries and maps errors', () => {
    TestBed.configureTestingModule({ providers: [provideMockStore()] });
    const store = TestBed.inject(MockStore);
    const dispatch = jest.spyOn(store, 'dispatch');
    const service = TestBed.inject(NotifyService);

    service.success('Saved', { title: 'Invoice' });
    service.error(new HttpErrorResponse({ status: 500, error: { message: 'Server down' } }));
    service.info('   ');
    service.result(null);
    service.result({ tone: 'warning', message: '2 of 3 deleted' });

    const added = dispatch.mock.calls.map(([action]) => action as ReturnType<typeof notificationAdded>);

    expect(added).toHaveLength(3);
    expect(added[2].entry).toMatchObject({ severity: 'warning', message: '2 of 3 deleted' });
    expect(added[0].entry).toMatchObject({ severity: 'success', title: 'Invoice', message: 'Saved' });
    expect(added[1].entry).toMatchObject({ severity: 'danger', message: 'Server down' });
  });

  it('is a no-op without a store', () => {
    TestBed.configureTestingModule({ providers: [{ provide: Store, useValue: null }] });

    expect(() => TestBed.inject(NotifyService).success('x')).not.toThrow();
  });
});

describe('notification center effects', () => {
  let actions$: Subject<Action>;
  const event: ServerNotificationEvent = {
    id: 'e1',
    type: 'antivirus_threat.detected',
    severity: 'danger',
    occurredAt: '2026-12-21T10:00:00.000Z',
    params: { infected: 2 },
    source: 'platform',
  };

  function setup(extraProviders: unknown[] = [], desktopEnabled = false) {
    actions$ = new ReplaySubject<Action>();
    TestBed.configureTestingModule({
      providers: [
        provideMockActions(() => actions$),
        provideMockStore({
          initialState: {
            [NOTIFICATION_CENTER_FEATURE_KEY]: { ...createInitialNotificationCenterState(), desktopEnabled },
          },
        }),
        { provide: Router, useValue: { navigate: jest.fn() } },
        ...(extraProviders as never[]),
      ],
    });
  }

  afterEach(() => {
    resetNotificationCenterSocketForTests();
    sockets.length = 0;
  });

  it('renders server events through the renderer', async () => {
    setup([
      {
        provide: NOTIFICATION_EVENT_RENDERER,
        useValue: (e: ServerNotificationEvent) =>
          e.type === 'drop.me' ? null : { severity: e.severity, message: 'Threat found', desktop: true },
      },
    ]);
    actions$.next(serverNotificationReceived({ event }));
    actions$.next(serverNotificationReceived({ event: { ...event, id: 'e2', type: 'drop.me' } }));
    actions$.complete();

    const results = (await firstValueFrom(
      TestBed.runInInjectionContext(() => renderServerNotification$()).pipe(toArray()),
    )) as Array<ReturnType<typeof notificationAdded>>;

    expect(results).toHaveLength(1);
    expect(results[0].entry).toMatchObject({
      eventId: 'e1',
      type: 'antivirus_threat.detected',
      source: 'platform',
      occurredAt: event.occurredAt,
      message: 'Threat found',
      desktop: true,
    });
  });

  it('does not connect without an environment', () => {
    setup();
    TestBed.runInInjectionContext(() => connectNotificationCenter$()).subscribe();
    actions$.next(connectNotificationCenter());

    expect(sockets).toHaveLength(0);
  });

  it('connects with merged auth and maps notification events', async () => {
    setup([
      {
        provide: NOTIFICATION_CENTER_ENVIRONMENT,
        useValue: { websocketUrl: 'http://api/socket/notifications', socketAuthExtra: { tenantId: 't1' } },
      },
      { provide: NOTIFICATION_CENTER_SOCKET_AUTH, useValue: () => of({ Authorization: 'Bearer x' }) },
    ]);
    const emitted: Action[] = [];

    TestBed.runInInjectionContext(() => connectNotificationCenter$()).subscribe((action) => emitted.push(action));
    actions$.next(connectNotificationCenter());

    const socket = sockets[0];
    const auth = socket.options['auth'] as (cb: (data: Record<string, unknown>) => void) => void;

    expect(await new Promise((resolve) => auth(resolve))).toEqual({ Authorization: 'Bearer x', tenantId: 't1' });
    socket.handlers['notification'](event);
    socket.handlers['notification']({ bogus: true });
    expect(emitted).toEqual([serverNotificationReceived({ event })]);
  });

  it('raises OS notifications for hidden tabs only', () => {
    const instances: Array<{ title: string; options: NotificationOptions; onclick?: () => void }> = [];
    const FakeNotification = jest.fn(function (this: unknown, title: string, options: NotificationOptions) {
      instances.push({ title, options });

      return Object.assign(this as object, { close: jest.fn() });
    }) as unknown as typeof Notification;

    Object.assign(FakeNotification, { permission: 'granted' });
    (globalThis as { Notification?: unknown }).Notification = FakeNotification;
    const hasFocus = jest.spyOn(document, 'hasFocus');

    try {
      setup([], true);
      TestBed.runInInjectionContext(() => showDesktopNotification$()).subscribe();

      hasFocus.mockReturnValue(true);
      actions$.next(notificationAdded({ entry: entry({ desktop: true, eventId: 'e1' }), toast: true }));
      expect(instances).toHaveLength(0);

      hasFocus.mockReturnValue(false);
      actions$.next(notificationAdded({ entry: entry({ desktop: false }), toast: true }));
      actions$.next(
        notificationAdded({ entry: entry({ desktop: true, eventId: 'e2', title: 'Threat' }), toast: true }),
      );
      expect(instances).toEqual([{ title: 'Threat', options: { body: 'Saved', tag: 'e2' } }]);
    } finally {
      hasFocus.mockRestore();
      delete (globalThis as { Notification?: unknown }).Notification;
    }
  });
});
