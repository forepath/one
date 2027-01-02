import { inject } from '@angular/core';
import { notificationErrorMessage } from '@forepath/shared/frontend/data-access-notification-center';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, concatMap, map, of, switchMap } from 'rxjs';

import { NotificationPreferencesService } from '../../services/notification-preferences.service';

import { NotificationPreferencesActions } from './notification-preferences.actions';

const FALLBACK_ERROR = 'An unexpected error occurred';
const load = createEffect(
  (actions$ = inject(Actions), service = inject(NotificationPreferencesService)) =>
    actions$.pipe(
      ofType(NotificationPreferencesActions.load),
      switchMap(() =>
        service.get().pipe(
          map((preferences) => NotificationPreferencesActions.loadSuccess({ preferences })),
          catchError((error) =>
            of(NotificationPreferencesActions.loadFailure({ error: notificationErrorMessage(error, FALLBACK_ERROR) })),
          ),
        ),
      ),
    ),
  { functional: true },
);
const update = createEffect(
  (actions$ = inject(Actions), service = inject(NotificationPreferencesService)) =>
    actions$.pipe(
      ofType(NotificationPreferencesActions.update),
      concatMap(({ changes }) =>
        service.update(changes).pipe(
          map((preferences) => NotificationPreferencesActions.updateSuccess({ preferences })),
          catchError((error) =>
            of(
              NotificationPreferencesActions.updateFailure({ error: notificationErrorMessage(error, FALLBACK_ERROR) }),
            ),
          ),
        ),
      ),
    ),
  { functional: true },
);
/** A failed update reloads the stored preferences (reverts the optimistic switch). */
const reloadAfterFailure = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(NotificationPreferencesActions.updateFailure),
      map(() => NotificationPreferencesActions.load()),
    ),
  { functional: true },
);

export const notificationPreferencesEffects = { load, update, reloadAfterFailure };
