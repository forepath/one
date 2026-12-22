import { TestBed } from '@angular/core/testing';
import { serverNotificationReceived } from '@forepath/shared/frontend/data-access-notification-center';
import { Actions } from '@ngrx/effects';
import { provideMockActions } from '@ngrx/effects/testing';
import { Subject, firstValueFrom, of, throwError, toArray } from 'rxjs';

import { ContributorNavigationService } from '../../services/contributor-navigation.service';

import {
  loadContributorNavigation,
  loadContributorNavigationFailure,
  loadContributorNavigationSuccess,
} from './contributor-navigation.actions';
import {
  CONTRIBUTOR_NAVIGATION_REFRESH_DEBOUNCE_MS,
  loadContributorNavigation$,
  refreshContributorNavigationOnServerEvent$,
} from './contributor-navigation.effects';

function serverEvent(type: string) {
  return serverNotificationReceived({
    event: { id: type, type, severity: 'info', occurredAt: '2026-12-22T00:00:00Z', params: {}, source: 'billing' },
  });
}

describe('ContributorNavigationEffects', () => {
  let actions$: Actions;
  const service = { getNavigation: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [provideMockActions(() => actions$), { provide: ContributorNavigationService, useValue: service }],
    });
  });

  it('loads the navigation', async () => {
    const navigation = { customer: [], admin: [] };

    actions$ = of(loadContributorNavigation());
    service.getNavigation.mockReturnValue(of(navigation));

    const action = await firstValueFrom(TestBed.runInInjectionContext(() => loadContributorNavigation$()));

    expect(action).toEqual(loadContributorNavigationSuccess({ navigation }));
  });

  it('maps errors to a failure', async () => {
    actions$ = of(loadContributorNavigation());
    service.getNavigation.mockReturnValue(throwError(() => new Error('offline')));

    const action = await firstValueFrom(TestBed.runInInjectionContext(() => loadContributorNavigation$()));

    expect(action).toEqual(loadContributorNavigationFailure({ error: 'offline' }));
  });

  it('reloads once after a burst of relevant server events and ignores others', async () => {
    jest.useFakeTimers();

    try {
      const source = new Subject<ReturnType<typeof serverEvent>>();

      actions$ = source.asObservable() as Actions;

      const emitted = firstValueFrom(
        TestBed.runInInjectionContext(() => refreshContributorNavigationOnServerEvent$()).pipe(toArray()),
      );

      source.next(serverEvent('invoice.created'));
      source.next(serverEvent('addon.activated'));
      source.next(serverEvent('subscription.config_changed'));
      jest.advanceTimersByTime(CONTRIBUTOR_NAVIGATION_REFRESH_DEBOUNCE_MS + 1);
      source.next(serverEvent('invoice.paid'));
      source.complete();

      await expect(emitted).resolves.toEqual([loadContributorNavigation()]);
    } finally {
      jest.useRealTimers();
    }
  });
});
