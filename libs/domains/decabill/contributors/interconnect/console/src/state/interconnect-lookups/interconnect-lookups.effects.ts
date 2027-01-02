import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, EMPTY, filter, groupBy, map, mergeMap, of, switchMap, takeUntil } from 'rxjs';

import { normalizeInterconnectError } from '../../labels/interconnect-errors.labels';
import { InterconnectService } from '../../services/interconnect.service';

import {
  clearInterconnectLookup,
  loadInterconnectLookup,
  loadInterconnectLookupFailure,
  loadInterconnectLookupSuccess,
  loadInterconnectOwners,
  loadInterconnectOwnerSuccess,
} from './interconnect-lookups.actions';

/** Different dialogs do not disturb each other. Within one kind only the last request counts. */
export const loadInterconnectLookup$ = createEffect(
  (actions$ = inject(Actions), service = inject(InterconnectService)) =>
    actions$.pipe(
      ofType(loadInterconnectLookup),
      groupBy(({ request }) => request.kind),
      mergeMap((requests$) =>
        requests$.pipe(
          switchMap(({ request }) =>
            service.lookup(request).pipe(
              map((data) => loadInterconnectLookupSuccess({ lookup: request.kind, data })),
              catchError((error) =>
                of(loadInterconnectLookupFailure({ lookup: request.kind, error: normalizeInterconnectError(error) })),
              ),
              takeUntil(
                actions$.pipe(
                  ofType(clearInterconnectLookup),
                  filter(({ lookup }) => lookup === request.kind),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  { functional: true },
);

/** An owner who cannot be read stays without an address in the list. */
export const loadInterconnectOwners$ = createEffect(
  (actions$ = inject(Actions), service = inject(InterconnectService)) =>
    actions$.pipe(
      ofType(loadInterconnectOwners),
      mergeMap(({ userIds }) => userIds),
      mergeMap((userId) =>
        service.findOwnerEmail(userId).pipe(
          mergeMap((email) => (email ? of(loadInterconnectOwnerSuccess({ userId, email })) : EMPTY)),
          catchError(() => EMPTY),
        ),
      ),
    ),
  { functional: true },
);
