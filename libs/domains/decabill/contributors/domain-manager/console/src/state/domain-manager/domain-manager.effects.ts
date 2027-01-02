import { inject } from '@angular/core';
import { SECOND_FACTOR } from '@forepath/decabill/frontend/util-contributor-host';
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

import { DOMAIN_CHANGE_AREAS, DOMAIN_VIEWS } from '../../constants/domain-requests.constants';
import { DomainRequestsService } from '../../services/domain-requests.service';
import type { DomainView } from '../../types/domain-requests.types';
import { domainErrorMessage } from '../../utils/domain-errors.utils';

import {
  change,
  changeFailure,
  changeSuccess,
  closeView,
  load,
  loadFailure,
  loadSuccess,
} from './domain-manager.actions';

/** Ends a request when the view that needs it closes. */
function untilClosed<T>(
  actions$: Actions,
  isOf: (view: (typeof DOMAIN_VIEWS)[DomainView]) => boolean,
): MonoTypeOperatorFunction<T> {
  return takeUntil(
    actions$.pipe(
      ofType(closeView),
      filter(({ view }) => isOf(DOMAIN_VIEWS[view])),
    ),
  );
}

/** A newer request for the same value replaces the older one. */
export const loadDomainValue$ = createEffect(
  (actions$ = inject(Actions), requests = inject(DomainRequestsService)) =>
    actions$.pipe(
      ofType(load),
      groupBy(({ request }) => request.kind),
      mergeMap((ofKind$) =>
        ofKind$.pipe(
          switchMap(({ request, silent }) =>
            requests.load(request).pipe(
              map((value) => loadSuccess({ request, value })),
              catchError((error: unknown) => of(loadFailure({ request, error: domainErrorMessage(error), silent }))),
              untilClosed(actions$, ({ values }) => values.includes(request.kind)),
            ),
          ),
        ),
      ),
    ),
  { functional: true },
);

export const changeDomain$ = createEffect(
  (actions$ = inject(Actions), requests = inject(DomainRequestsService), secondFactor = inject(SECOND_FACTOR)) =>
    actions$.pipe(
      ofType(change),
      mergeMap(({ change: wanted }) =>
        requests.change(wanted).pipe(
          map((result) => changeSuccess({ change: wanted, result })),
          catchError((error: unknown) =>
            of(
              changeFailure({
                failure: {
                  kind: wanted.kind,
                  message: domainErrorMessage(error),
                  challenge: secondFactor.readChallenge(error),
                },
              }),
            ),
          ),
          untilClosed(actions$, ({ areas }) => areas.includes(DOMAIN_CHANGE_AREAS[wanted.kind])),
        ),
      ),
    ),
  { functional: true },
);
