import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { type Action, Store } from '@ngrx/store';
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
import { NetworkServicePresetsService } from '../../services/network-service-presets.service';
import type { NetworkPresetKind, NetworkServicePreset, NetworkServiceRef } from '../../types/network-presets.types';
import type { NetworkServicePresetChange } from '../../types/network-state.types';
import { loadNetworkIps } from '../network-ips/network-ips.actions';
import { loadNetworkOverview } from '../network-manager/network-manager.actions';

import {
  changeNetworkServicePreset,
  changeNetworkServicePresetFailure,
  changeNetworkServicePresetSuccess,
  clearNetworkServicePresets,
  enterNetworkServicePresets,
  loadNetworkServicePresets,
  loadNetworkServicePresetsFailure,
  loadNetworkServicePresetsSuccess,
} from './network-service-presets.actions';
import {
  selectNetworkPresetPending,
  selectNetworkServicePresetsBusy,
  selectNetworkServicePresetsKind,
  selectNetworkServicePresetsRef,
} from './network-service-presets.selectors';

/** A preset changes the server: the rules or settings around the list are read again. */
function reloadSurroundings(kind: NetworkPresetKind): Action[] {
  return kind === 'ips' ? [loadNetworkIps(), loadNetworkOverview({})] : [loadNetworkOverview({})];
}

function sendChange(
  service: NetworkServicePresetsService,
  ref: NetworkServiceRef,
  change: NetworkServicePresetChange,
): Observable<NetworkServicePreset | null> {
  switch (change.type) {
    case 'attach':
      return service.attachPreset(ref, change.presetId);
    case 'saveOverrides':
      return service.saveOverrides(ref, change.assignmentId, change.overrides);
    case 'update':
      return service.updatePreset(ref, change.assignmentId);
    case 'detach':
      return service.detachPreset(ref, change.assignmentId).pipe(map(() => null));
  }
}

export const loadNetworkServicePresetsOnEnter$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(enterNetworkServicePresets),
      map(() => loadNetworkServicePresets({})),
    ),
  { functional: true },
);

/** Once the last waiting preset is through, the server has other rules or settings. */
export const loadNetworkServicePresets$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(NetworkServicePresetsService)) =>
    actions$.pipe(
      ofType(loadNetworkServicePresets),
      withLatestFrom(
        store.select(selectNetworkServicePresetsRef),
        store.select(selectNetworkServicePresetsKind),
        store.select(selectNetworkPresetPending),
      ),
      switchMap(([{ silent }, ref, kind, wasPending]) =>
        ref
          ? service.listPresets(ref).pipe(
              mergeMap((data) => {
                const isPending = data.assigned.some((preset) => preset.kind === kind && preset.state === 'pending');

                return [
                  loadNetworkServicePresetsSuccess({ data }),
                  ...(wasPending && !isPending ? reloadSurroundings(kind) : []),
                ];
              }),
              catchError((error) =>
                of(loadNetworkServicePresetsFailure({ error: networkErrorMessage(error), silent })),
              ),
              takeUntil(actions$.pipe(ofType(clearNetworkServicePresets))),
            )
          : [],
      ),
    ),
  { functional: true },
);

/** A rollout from the preset page or the background is followed until it is through. */
export const pollNetworkServicePresets$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(enterNetworkServicePresets),
      switchMap(() =>
        interval(NETWORK_PRESETS_POLL_MS).pipe(
          withLatestFrom(store.select(selectNetworkPresetPending), store.select(selectNetworkServicePresetsBusy)),
          filter(([, isPending, isBusy]) => isPending && !isBusy),
          map(() => loadNetworkServicePresets({ silent: true })),
          takeUntil(actions$.pipe(ofType(clearNetworkServicePresets))),
        ),
      ),
    ),
  { functional: true },
);

export const changeNetworkServicePreset$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(NetworkServicePresetsService)) =>
    actions$.pipe(
      ofType(changeNetworkServicePreset),
      withLatestFrom(store.select(selectNetworkServicePresetsRef)),
      mergeMap(([{ change }, ref]) =>
        ref
          ? sendChange(service, ref, change).pipe(
              map((preset) =>
                changeNetworkServicePresetSuccess({
                  outcome: { type: change.type, state: preset?.state ?? null, error: preset?.error ?? null },
                }),
              ),
              catchError((error) =>
                of(changeNetworkServicePresetFailure({ changeType: change.type, error: networkErrorMessage(error) })),
              ),
              takeUntil(actions$.pipe(ofType(clearNetworkServicePresets, enterNetworkServicePresets))),
            )
          : [],
      ),
    ),
  { functional: true },
);

export const reloadAfterNetworkServicePresetChange$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(changeNetworkServicePresetSuccess),
      withLatestFrom(store.select(selectNetworkServicePresetsKind)),
      mergeMap(([, kind]) => [loadNetworkServicePresets({ silent: true }), ...reloadSurroundings(kind)]),
    ),
  { functional: true },
);

/** A refused change may mean that the list is out of date. */
export const reloadAfterNetworkServicePresetFailure$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(changeNetworkServicePresetFailure),
      filter(({ changeType }) => changeType !== 'detach'),
      map(() => loadNetworkServicePresets({ silent: true })),
    ),
  { functional: true },
);
