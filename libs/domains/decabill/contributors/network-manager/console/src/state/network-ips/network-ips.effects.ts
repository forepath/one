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
import { NetworkIpsService } from '../../services/network-ips.service';
import type { NetworkServiceRef } from '../../types/network-presets.types';
import type { NetworkIpsChange } from '../../types/network-state.types';
import { loadNetworkOverview } from '../network-manager/network-manager.actions';

import {
  changeNetworkIps,
  changeNetworkIpsFailure,
  changeNetworkIpsSuccess,
  clearNetworkIps,
  enterNetworkIps,
  loadNetworkIps,
  loadNetworkIpsFailure,
  loadNetworkIpsSuccess,
} from './network-ips.actions';
import {
  selectNetworkIps,
  selectNetworkIpsBusy,
  selectNetworkIpsRef,
  selectNetworkIpsTransitional,
} from './network-ips.selectors';

/** Sends the change and says whether the server has confirmed it. */
function sendChange(service: NetworkIpsService, ref: NetworkServiceRef, change: NetworkIpsChange): Observable<boolean> {
  switch (change.type) {
    case 'enable':
      return service.enable(ref, change.mode).pipe(map(() => true));
    case 'disable':
      return service.disable(ref).pipe(map(() => true));
    case 'saveSettings':
      return service.saveSettings(ref, change.settings).pipe(map(({ status }) => status === 'applied'));
    case 'block':
      return service.blockAddress(ref, change.address).pipe(map(() => true));
    case 'unblock':
      return service.unblockAddress(ref, change.address).pipe(map(() => true));
  }
}

export const loadNetworkIpsOnEnter$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(enterNetworkIps),
      map(() => loadNetworkIps()),
    ),
  { functional: true },
);

/** A status that changed since the last time also changes the list of the tab. */
export const loadNetworkIps$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(NetworkIpsService)) =>
    actions$.pipe(
      ofType(loadNetworkIps),
      withLatestFrom(store.select(selectNetworkIpsRef), store.select(selectNetworkIps)),
      switchMap(([, ref, before]) =>
        ref
          ? service.getState(ref).pipe(
              mergeMap((ips) => [
                loadNetworkIpsSuccess({ ips }),
                ...(before && before.status !== ips.status ? [loadNetworkOverview({})] : []),
              ]),
              catchError((error) => of(loadNetworkIpsFailure({ error: networkErrorMessage(error) }))),
              takeUntil(actions$.pipe(ofType(clearNetworkIps))),
            )
          : [],
      ),
    ),
  { functional: true },
);

/** Reads the state again until IDS / IPS is set up or removed. */
export const pollNetworkIps$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(enterNetworkIps),
      switchMap(() =>
        interval(NETWORK_PRESETS_POLL_MS).pipe(
          withLatestFrom(store.select(selectNetworkIpsTransitional), store.select(selectNetworkIpsBusy)),
          filter(([, isTransitional, isBusy]) => isTransitional && !isBusy),
          map(() => loadNetworkIps()),
          takeUntil(actions$.pipe(ofType(clearNetworkIps))),
        ),
      ),
    ),
  { functional: true },
);

export const changeNetworkIps$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(NetworkIpsService)) =>
    actions$.pipe(
      ofType(changeNetworkIps),
      withLatestFrom(store.select(selectNetworkIpsRef)),
      mergeMap(([{ change }, ref]) =>
        ref
          ? sendChange(service, ref, change).pipe(
              map((isConfirmed) => changeNetworkIpsSuccess({ outcome: { type: change.type, isConfirmed } })),
              catchError((error) => of(changeNetworkIpsFailure({ error: networkErrorMessage(error) }))),
              takeUntil(actions$.pipe(ofType(clearNetworkIps, enterNetworkIps))),
            )
          : [],
      ),
    ),
  { functional: true },
);

/** The list of the tab and the history show the change as well. */
export const reloadNetworkIpsAfterChange$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(changeNetworkIpsSuccess),
      mergeMap(() => [loadNetworkIps(), loadNetworkOverview({})]),
    ),
  { functional: true },
);
