import { inject } from '@angular/core';
import { SECOND_FACTOR } from '@forepath/decabill/frontend/util-contributor-host';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import {
  catchError,
  EMPTY,
  filter,
  groupBy,
  map,
  mergeMap,
  type MonoTypeOperatorFunction,
  of,
  switchMap,
  takeUntil,
  timer,
} from 'rxjs';

import { BACKUPS_POLL_MS } from '../../constants/backup-manager.constants';
import { BACKUP_VIEWS } from '../../constants/backup-requests.constants';
import { backupErrorMessage } from '../../labels/backup-errors.labels';
import { BackupRequestsService } from '../../services/backup-requests.service';
import type { BackupView } from '../../types/backup-requests.types';
import { needsPolling } from '../../utils/backup-polling.utils';

import {
  change,
  changeFailure,
  changeSuccess,
  closeView,
  load,
  loadFailure,
  loadSuccess,
} from './backup-manager.actions';

/** Ends a request when the view that needs it closes. */
function untilClosed<T>(
  actions$: Actions,
  isOf: (view: (typeof BACKUP_VIEWS)[BackupView]) => boolean,
): MonoTypeOperatorFunction<T> {
  return takeUntil(
    actions$.pipe(
      ofType(closeView),
      filter(({ view }) => isOf(BACKUP_VIEWS[view])),
    ),
  );
}

/** A newer request for the same value replaces the older one. */
export const loadBackupValue$ = createEffect(
  (actions$ = inject(Actions), requests = inject(BackupRequestsService)) =>
    actions$.pipe(
      ofType(load),
      groupBy(({ request }) => request.kind),
      mergeMap((ofKind$) =>
        ofKind$.pipe(
          switchMap(({ request }) =>
            requests.load(request).pipe(
              map((value) => loadSuccess({ request, value })),
              catchError((error: unknown) => of(loadFailure({ request, error: backupErrorMessage(error) }))),
              untilClosed(actions$, ({ values }) => values.includes(request.kind)),
            ),
          ),
        ),
      ),
    ),
  { functional: true },
);

/** Reads a value again while the server still works on it. Every other request for the value starts the wait anew. */
export const pollBackupValue$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(load, loadSuccess),
      groupBy(({ request }) => request.kind),
      mergeMap((ofKind$) =>
        ofKind$.pipe(
          switchMap((action) =>
            action.type === loadSuccess.type && needsPolling(action.request.kind, action.value)
              ? timer(BACKUPS_POLL_MS).pipe(
                  map(() => load({ request: action.request })),
                  untilClosed(actions$, ({ values }) => values.includes(action.request.kind)),
                )
              : EMPTY,
          ),
        ),
      ),
    ),
  { functional: true },
);

export const changeBackups$ = createEffect(
  (actions$ = inject(Actions), requests = inject(BackupRequestsService), secondFactor = inject(SECOND_FACTOR)) =>
    actions$.pipe(
      ofType(change),
      mergeMap(({ change: wanted }) =>
        requests.change(wanted).pipe(
          map((result) => changeSuccess({ kind: wanted.kind, result })),
          catchError((error: unknown) =>
            of(
              changeFailure({
                failure: {
                  kind: wanted.kind,
                  message: backupErrorMessage(error),
                  challenge: secondFactor.readChallenge(error),
                },
              }),
            ),
          ),
          untilClosed(actions$, ({ changes }) => changes.includes(wanted.kind)),
        ),
      ),
    ),
  { functional: true },
);
