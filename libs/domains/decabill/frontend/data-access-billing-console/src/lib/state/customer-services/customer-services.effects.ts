import { inject } from '@angular/core';
import { serverNotificationReceived } from '@forepath/shared/frontend/data-access-notification-center';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { catchError, debounceTime, filter, map, of, switchMap, withLatestFrom } from 'rxjs';

import { SubscriptionItemsService } from '../../services/subscription-items.service';
import { updateDisplayNameSuccess } from '../service-detail/service-detail.actions';

import {
  loadCustomerServices,
  loadCustomerServicesFailure,
  loadCustomerServicesSuccess,
  refreshCustomerServices,
} from './customer-services.actions';
import { selectCustomerServicesState } from './customer-services.selectors';

/** Debounce for bursts of server events (one order publishes several). */
export const CUSTOMER_SERVICES_REFRESH_DEBOUNCE_MS = 1_000;

export const loadCustomerServices$ = createEffect(
  (actions$ = inject(Actions), service = inject(SubscriptionItemsService)) =>
    actions$.pipe(
      ofType(loadCustomerServices),
      switchMap(({ query }) =>
        service.listServices(query).pipe(
          map((list) => loadCustomerServicesSuccess({ list })),
          catchError((error: Error) =>
            of(loadCustomerServicesFailure({ error: error?.message ?? 'Failed to load services' })),
          ),
        ),
      ),
    ),
  { functional: true },
);

export const refreshCustomerServices$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(refreshCustomerServices),
      withLatestFrom(store.select(selectCustomerServicesState)),
      // A page change under way brings fresh data anyway; refreshing would load the page the user just left.
      filter(([, state]) => state.loaded && !state.loading),
      map(([, state]) => loadCustomerServices({ query: { limit: state.limit, offset: state.offset } })),
    ),
  { functional: true },
);

/** Services started, ended, renamed or changed state (the list is sorted by name, so a rename may move them). */
export const refreshCustomerServicesOnChange$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(serverNotificationReceived, updateDisplayNameSuccess),
      filter((action) => !('event' in action) || !!action.event?.type?.startsWith('subscription.')),
      debounceTime(CUSTOMER_SERVICES_REFRESH_DEBOUNCE_MS),
      map(() => refreshCustomerServices()),
    ),
  { functional: true },
);
