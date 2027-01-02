import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import {
  catchError,
  filter,
  interval,
  map,
  mergeMap,
  type Observable,
  of,
  switchMap,
  takeUntil,
  withLatestFrom,
} from 'rxjs';

import { NETWORK_PRESETS_POLL_MS } from '../../constants/network-manager.constants';
import { networkErrorMessage } from '../../labels/network-errors.labels';
import { NetworkPresetsService } from '../../services/network-presets.service';
import type { NetworkPresetChange } from '../../types/network-state.types';

import {
  changeNetworkPreset,
  changeNetworkPresetFailure,
  changeNetworkPresetSuccess,
  clearNetworkPresets,
  enterNetworkPresets,
  loadNetworkPresets,
  loadNetworkPresetsFailure,
  loadNetworkPresetsSuccess,
} from './network-presets.actions';
import {
  selectNetworkPresetsAdminMode,
  selectNetworkPresetsKind,
  selectNetworkRolloutRunning,
} from './network-presets.selectors';

function sendChange(
  service: NetworkPresetsService,
  change: NetworkPresetChange,
  isAdmin: boolean,
): Observable<unknown> {
  switch (change.type) {
    case 'create':
      return service.createPreset(change.input, isAdmin);
    case 'update':
      return service.updatePreset(change.presetId, change.input, isAdmin);
    case 'delete':
      return service.deletePreset(change.presetId, isAdmin);
    case 'resume':
      return service.resumeRollout(change.presetId, isAdmin);
  }
}

export const loadNetworkPresetsOnEnter$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(enterNetworkPresets),
      map(() => loadNetworkPresets({})),
    ),
  { functional: true },
);

export const loadNetworkPresets$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(NetworkPresetsService)) =>
    actions$.pipe(
      ofType(loadNetworkPresets),
      withLatestFrom(store.select(selectNetworkPresetsKind), store.select(selectNetworkPresetsAdminMode)),
      switchMap(([{ silent }, kind, isAdmin]) =>
        kind
          ? service.listPresets(kind, isAdmin).pipe(
              map((presets) => loadNetworkPresetsSuccess({ presets })),
              catchError((error) => of(loadNetworkPresetsFailure({ error: networkErrorMessage(error), silent }))),
              takeUntil(actions$.pipe(ofType(clearNetworkPresets))),
            )
          : [],
      ),
    ),
  { functional: true },
);

/** Follows a running rollout. */
export const pollNetworkPresets$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(enterNetworkPresets),
      switchMap(() =>
        interval(NETWORK_PRESETS_POLL_MS).pipe(
          withLatestFrom(store.select(selectNetworkRolloutRunning)),
          filter(([, isRunning]) => isRunning),
          map(() => loadNetworkPresets({ silent: true })),
          takeUntil(actions$.pipe(ofType(clearNetworkPresets))),
        ),
      ),
    ),
  { functional: true },
);

export const changeNetworkPreset$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(NetworkPresetsService)) =>
    actions$.pipe(
      ofType(changeNetworkPreset),
      withLatestFrom(store.select(selectNetworkPresetsAdminMode)),
      mergeMap(([{ change }, isAdmin]) =>
        sendChange(service, change, isAdmin).pipe(
          map(() => changeNetworkPresetSuccess({ changeType: change.type })),
          catchError((error) =>
            of(changeNetworkPresetFailure({ failure: { type: change.type, error: networkErrorMessage(error) } })),
          ),
          takeUntil(actions$.pipe(ofType(clearNetworkPresets, enterNetworkPresets))),
        ),
      ),
    ),
  { functional: true },
);

export const reloadNetworkPresetsAfterChange$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(changeNetworkPresetSuccess),
      map(() => loadNetworkPresets({})),
    ),
  { functional: true },
);
