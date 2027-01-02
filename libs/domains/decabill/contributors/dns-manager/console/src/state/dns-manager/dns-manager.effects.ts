import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import {
  catchError,
  filter,
  groupBy,
  map,
  mergeMap,
  type MonoTypeOperatorFunction,
  of,
  switchMap,
  takeUntil,
} from 'rxjs';

import { DNS_CHANGE_AREAS, DNS_VIEWS } from '../../constants/dns-manager.constants';
import { DnsRequestsService } from '../../services/dns-requests.service';
import type { DnsView } from '../../types/dns-requests.types';
import { dnsErrorLink, dnsErrorMessage } from '../../utils/dns-errors.utils';

import { change, changeFailure, changeSuccess, closeView, load, loadFailure, loadSuccess } from './dns-manager.actions';

/** Ends a request when the view that needs it closes. */
function untilClosed<T>(
  actions$: Actions,
  isOf: (view: (typeof DNS_VIEWS)[DnsView]) => boolean,
): MonoTypeOperatorFunction<T> {
  return takeUntil(
    actions$.pipe(
      ofType(closeView),
      filter(({ view }) => isOf(DNS_VIEWS[view])),
    ),
  );
}

/** A newer request for the same value replaces the older one. */
export const loadDnsValue$ = createEffect(
  (actions$ = inject(Actions), requests = inject(DnsRequestsService)) =>
    actions$.pipe(
      ofType(load),
      groupBy(({ request }) => request.kind),
      mergeMap((ofKind$) =>
        ofKind$.pipe(
          switchMap(({ request }) =>
            requests.load(request).pipe(
              map((value) => loadSuccess({ request, value })),
              catchError((error: unknown) => of(loadFailure({ request, error: dnsErrorMessage(error) }))),
              untilClosed(actions$, ({ values }) => values.includes(request.kind)),
            ),
          ),
        ),
      ),
    ),
  { functional: true },
);

export const changeDns$ = createEffect(
  (actions$ = inject(Actions), requests = inject(DnsRequestsService)) =>
    actions$.pipe(
      ofType(change),
      mergeMap(({ change: wanted }) =>
        requests.change(wanted).pipe(
          map((result) => changeSuccess({ change: wanted, result })),
          catchError((error: unknown) =>
            of(
              changeFailure({
                failure: { kind: wanted.kind, message: dnsErrorMessage(error), link: dnsErrorLink(error) },
              }),
            ),
          ),
          untilClosed(actions$, ({ areas }) => areas.includes(DNS_CHANGE_AREAS[wanted.kind])),
        ),
      ),
    ),
  { functional: true },
);
