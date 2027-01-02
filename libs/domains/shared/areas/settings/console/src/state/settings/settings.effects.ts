import { inject } from '@angular/core';
import type { SettingStateView } from '@forepath/settings-api';
import { notificationErrorMessage } from '@forepath/shared/frontend/data-access-notification-center';
import { readEntryConflict } from '@forepath/shared/frontend/util-versions';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { catchError, map, mergeMap, of, switchMap, withLatestFrom } from 'rxjs';

import { SettingsService } from '../../services/settings.service';

import { SettingsActions } from './settings.actions';
import { selectTarget } from './settings.selectors';

const loadSettings = createEffect(
  (actions = inject(Actions), store = inject(Store), settings = inject(SettingsService)) =>
    actions.pipe(
      ofType(SettingsActions.loadSettings, SettingsActions.refreshSettings),
      withLatestFrom(store.select(selectTarget)),
      switchMap(([, target]) =>
        settings.getOverview(target).pipe(
          map((overview) => SettingsActions.loadSettingsSuccess({ overview })),
          catchError((error) => of(SettingsActions.loadSettingsFailure({ error: notificationErrorMessage(error) }))),
        ),
      ),
    ),
  { functional: true },
);
const changeSetting = createEffect(
  (actions = inject(Actions), settings = inject(SettingsService)) =>
    actions.pipe(
      ofType(SettingsActions.changeSetting),
      mergeMap(({ change }) =>
        settings.saveChange(change).pipe(
          map((setting) => SettingsActions.changeSettingSuccess({ change, setting })),
          catchError((error) => {
            const current = readEntryConflict<SettingStateView>(error);

            return of(
              current
                ? SettingsActions.changeSettingConflict({ change, current })
                : SettingsActions.changeSettingFailure({ change, error: notificationErrorMessage(error) }),
            );
          }),
        ),
      ),
    ),
  { functional: true },
);

export const settingsEffects = { loadSettings, changeSetting };
