import { inject } from '@angular/core';
import { notificationErrorMessage } from '@forepath/shared/frontend/data-access-notification-center';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, concatMap, map, of, switchMap } from 'rxjs';

import { NotificationPreferencesService } from '../../services/notification-preferences.service';

import {
  loadNotificationPreferences,
  loadNotificationPreferencesFailure,
  loadNotificationPreferencesSuccess,
  updateNotificationPreferences,
  updateNotificationPreferencesFailure,
  updateNotificationPreferencesSuccess,
} from './notification-preferences.actions';

const FALLBACK_ERROR = 'An unexpected error occurred';

export const loadNotificationPreferences$ = createEffect(
  (actions$ = inject(Actions), service = inject(NotificationPreferencesService)) =>
    actions$.pipe(
      ofType(loadNotificationPreferences),
      switchMap(() =>
        service.getOwn().pipe(
          map((preferences) => loadNotificationPreferencesSuccess({ preferences })),
          catchError((error) =>
            of(loadNotificationPreferencesFailure({ error: notificationErrorMessage(error, FALLBACK_ERROR) })),
          ),
        ),
      ),
    ),
  { functional: true },
);

export const updateNotificationPreferences$ = createEffect(
  (actions$ = inject(Actions), service = inject(NotificationPreferencesService)) =>
    actions$.pipe(
      ofType(updateNotificationPreferences),
      concatMap(({ changes }) =>
        service.updateOwn(changes).pipe(
          map((preferences) => updateNotificationPreferencesSuccess({ preferences })),
          catchError((error) =>
            of(updateNotificationPreferencesFailure({ error: notificationErrorMessage(error, FALLBACK_ERROR) })),
          ),
        ),
      ),
    ),
  { functional: true },
);

/** A failed update reloads the stored preferences (reverts the optimistic switch). */
export const reloadNotificationPreferencesAfterFailure$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(updateNotificationPreferencesFailure),
      map(() => loadNotificationPreferences()),
    ),
  { functional: true },
);
