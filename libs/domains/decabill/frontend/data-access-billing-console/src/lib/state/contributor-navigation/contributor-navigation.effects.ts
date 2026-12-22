import { inject } from '@angular/core';
import { serverNotificationReceived } from '@forepath/shared/frontend/data-access-notification-center';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, debounceTime, filter, map, of, switchMap } from 'rxjs';

import { ContributorNavigationService } from '../../services/contributor-navigation.service';

import {
  loadContributorNavigation,
  loadContributorNavigationFailure,
  loadContributorNavigationSuccess,
} from './contributor-navigation.actions';

/**
 * Server events after which add-on entries may appear or disappear: a module add-on of the user's services changed,
 * a service started or ended, or (admins) a catalog add-on changed.
 */
export const CONTRIBUTOR_NAVIGATION_REFRESH_EVENTS: ReadonlySet<string> = new Set([
  'addon.activated',
  'addon.deactivated',
  'addon.created',
  'addon.updated',
  'addon.deleted',
  'subscription.provisioned',
  'subscription.config_changed',
  'subscription.canceled',
]);

/** Debounce for bursts of server events (one config change publishes several). */
export const CONTRIBUTOR_NAVIGATION_REFRESH_DEBOUNCE_MS = 1_000;

export const loadContributorNavigation$ = createEffect(
  (actions$ = inject(Actions), service = inject(ContributorNavigationService)) =>
    actions$.pipe(
      ofType(loadContributorNavigation),
      switchMap(() =>
        service.getNavigation().pipe(
          map((navigation) => loadContributorNavigationSuccess({ navigation })),
          catchError((error: Error) =>
            of(loadContributorNavigationFailure({ error: error?.message ?? 'Failed to load navigation' })),
          ),
        ),
      ),
    ),
  { functional: true },
);

export const refreshContributorNavigationOnServerEvent$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(serverNotificationReceived),
      filter(({ event }) => CONTRIBUTOR_NAVIGATION_REFRESH_EVENTS.has(event?.type)),
      debounceTime(CONTRIBUTOR_NAVIGATION_REFRESH_DEBOUNCE_MS),
      map(() => loadContributorNavigation()),
    ),
  { functional: true },
);
