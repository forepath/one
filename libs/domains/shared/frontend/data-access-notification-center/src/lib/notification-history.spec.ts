import { TestBed } from '@angular/core/testing';
import { provideMockActions } from '@ngrx/effects/testing';
import { Action } from '@ngrx/store';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { firstValueFrom, of, ReplaySubject, Subject, throwError, toArray } from 'rxjs';

import { NotificationHistoryService } from './services/notification-history.service';
import {
  clearNotifications,
  loadNotificationHistory,
  markAllNotificationsRead,
  markNotificationRead,
  notificationAdded,
  notificationHistoryLoaded,
  notificationStateReceived,
  removeNotification,
} from './state/notification-center/notification-center.actions';
import {
  loadNotificationHistory$,
  syncNotificationChanges$,
} from './state/notification-center/notification-center.effects';
import {
  createInitialNotificationCenterState,
  NOTIFICATION_CENTER_FEATURE_KEY,
  notificationCenterReducer,
} from './state/notification-center/notification-center.reducer';
import { NOTIFICATION_EVENT_RENDERER } from './tokens/notification-center-environment';
import type { NotificationEntry, StoredServerNotification } from './types/notification-center.types';
import { buildNotificationEntry } from './utils/notification-entry.utils';

function stored(partial: Partial<NotificationEntry> = {}): NotificationEntry {
  return { ...buildNotificationEntry({ severity: 'info', message: 'stored', persisted: true }), ...partial };
}

describe('stored notifications reducer', () => {
  it('replaces stored entries with the history, keeps local ones and existing ids', () => {
    const local = buildNotificationEntry({ severity: 'success', message: 'Saved', dedupeKey: 'local' });
    const shown = stored({ eventId: 'e1', occurredAt: '2026-12-21T10:00:00.000Z', dedupeKey: 'a' });
    let state = notificationCenterReducer(
      createInitialNotificationCenterState(),
      notificationAdded({ entry: local, toast: false }),
    );

    state = notificationCenterReducer(state, notificationAdded({ entry: shown, toast: true }));
    state = notificationCenterReducer(
      state,
      notificationHistoryLoaded({
        entries: [
          stored({ eventId: 'e2', occurredAt: '2026-12-21T11:00:00.000Z', read: true }),
          stored({ eventId: 'e1', occurredAt: '2026-12-21T10:00:00.000Z', read: true }),
        ],
      }),
    );

    expect(state.entries.map((entry) => entry.eventId ?? 'local')).toEqual(['local', 'e2', 'e1']);
    // The open toast keeps its entry (same id), now read.
    expect(state.entries.find((entry) => entry.eventId === 'e1')).toMatchObject({ id: shown.id, read: true });
    expect(state.toasts).toEqual([shown.id]);
  });

  it('applies state changes from other tabs to stored entries only', () => {
    const local = buildNotificationEntry({ severity: 'info', message: 'local', eventId: null });
    const a = stored({ eventId: 'a', dedupeKey: 'a' });
    const b = stored({ eventId: 'b', dedupeKey: 'b' });
    let state = [local, a, b].reduce(
      (current, entry) => notificationCenterReducer(current, notificationAdded({ entry, toast: true })),
      createInitialNotificationCenterState(),
    );

    state = notificationCenterReducer(state, notificationStateReceived({ state: { action: 'read', ids: ['a'] } }));
    expect(state.entries.find((entry) => entry.eventId === 'a')?.read).toBe(true);
    expect(state.entries.find((entry) => entry.eventId === 'b')?.read).toBe(false);

    state = notificationCenterReducer(state, notificationStateReceived({ state: { action: 'read_all' } }));
    expect(state.entries.find((entry) => entry.id === local.id)?.read).toBe(false);

    state = notificationCenterReducer(state, notificationStateReceived({ state: { action: 'removed', ids: ['a'] } }));
    expect(state.entries.map((entry) => entry.eventId)).toEqual(['b', null]);
    expect(state.toasts).not.toContain(a.id);

    state = notificationCenterReducer(state, notificationStateReceived({ state: { action: 'resolved', ids: ['b'] } }));
    expect(state.entries.find((entry) => entry.eventId === 'b')).toMatchObject({ resolved: true, read: true });

    state = notificationCenterReducer(state, notificationStateReceived({ state: { action: 'cleared' } }));
    expect(state.entries.map((entry) => entry.id)).toEqual([local.id]);
  });
});

describe('stored notifications effects', () => {
  let actions$: Subject<Action>;
  const history = {
    isEnabled: jest.fn(() => true),
    list: jest.fn(),
    markRead: jest.fn(() => of(undefined)),
    remove: jest.fn(() => of(undefined)),
    clear: jest.fn(() => of(undefined)),
  };

  function setup(entries: NotificationEntry[] = []) {
    actions$ = new ReplaySubject<Action>();
    jest.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideMockActions(() => actions$),
        provideMockStore({
          initialState: { [NOTIFICATION_CENTER_FEATURE_KEY]: { ...createInitialNotificationCenterState(), entries } },
        }),
        { provide: NotificationHistoryService, useValue: history },
        {
          provide: NOTIFICATION_EVENT_RENDERER,
          useValue: (event: StoredServerNotification) =>
            event.type === 'hidden.type'
              ? null
              : { severity: event.severity, message: `rendered ${event.type}`, desktop: true },
        },
      ],
    });

    return TestBed.inject(MockStore);
  }

  it('loads the history as read-aware, non-toasting entries', async () => {
    setup();
    history.list.mockReturnValue(
      of({
        items: [
          {
            id: 'e1',
            type: 'invoice.issued',
            severity: 'info',
            occurredAt: '2026-12-21T10:00:00.000Z',
            params: {},
            source: 'platform',
            readAt: null,
          },
          {
            id: 'e2',
            type: 'hidden.type',
            severity: 'info',
            occurredAt: '2026-12-21T09:00:00.000Z',
            params: {},
            source: 'platform',
            readAt: null,
          },
          {
            id: 'e3',
            type: 'payment.failed',
            severity: 'danger',
            occurredAt: '2026-12-21T08:00:00.000Z',
            params: {},
            source: 'platform',
            readAt: '2026-12-21T08:05:00.000Z',
          },
          {
            id: 'e4',
            type: 'antivirus_threat.detected',
            severity: 'danger',
            occurredAt: '2026-12-21T07:00:00.000Z',
            params: {},
            source: 'platform',
            readAt: null,
            resolvedAt: '2026-12-21T07:30:00.000Z',
          },
        ],
        unreadCount: 2,
        nextBefore: null,
      }),
    );
    actions$.next(loadNotificationHistory());
    actions$.complete();

    const [action] = (await firstValueFrom(
      TestBed.runInInjectionContext(() => loadNotificationHistory$()).pipe(toArray()),
    )) as Array<ReturnType<typeof notificationHistoryLoaded>>;

    expect(history.list).toHaveBeenCalledWith({ limit: 200 });
    expect(
      action.entries.map((entry) => [entry.eventId, entry.read, entry.persisted, entry.desktop, entry.resolved]),
    ).toEqual([
      ['e1', false, true, false, false],
      ['e3', true, true, false, false],
      // Resolved problems count as read.
      ['e4', true, true, false, true],
    ]);
  });

  it('ignores history failures', async () => {
    setup();
    history.list.mockReturnValue(throwError(() => new Error('offline')));
    actions$.next(loadNotificationHistory());
    actions$.complete();

    expect(
      await firstValueFrom(TestBed.runInInjectionContext(() => loadNotificationHistory$()).pipe(toArray())),
    ).toEqual([]);
  });

  it('sends read / remove / clear of stored entries to the server and resyncs on failure', async () => {
    const persisted = stored({ eventId: 'e1' });
    const local = buildNotificationEntry({ severity: 'success', message: 'local' });

    setup([persisted, local]);
    history.remove.mockReturnValueOnce(throwError(() => new Error('403')));
    actions$.next(markNotificationRead({ id: persisted.id }));
    actions$.next(markNotificationRead({ id: local.id }));
    actions$.next(markAllNotificationsRead());
    actions$.next(removeNotification({ id: persisted.id, eventId: 'e1' }));
    actions$.next(removeNotification({ id: local.id }));
    actions$.next(clearNotifications());
    actions$.complete();

    const emitted = await firstValueFrom(
      TestBed.runInInjectionContext(() => syncNotificationChanges$()).pipe(toArray()),
    );

    expect(history.markRead.mock.calls).toEqual([[{ ids: ['e1'] }], [{ all: true }]]);
    expect(history.remove).toHaveBeenCalledWith('e1');
    expect(history.clear).toHaveBeenCalledTimes(1);
    expect(emitted).toEqual([loadNotificationHistory()]);
  });
});
