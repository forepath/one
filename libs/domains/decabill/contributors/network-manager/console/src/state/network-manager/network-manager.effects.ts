import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import {
  catchError,
  exhaustMap,
  filter,
  map,
  type Observable,
  of,
  switchMap,
  takeUntil,
  timer,
  withLatestFrom,
} from 'rxjs';

import { NETWORK_MANAGER_POLL_MS } from '../../constants/network-manager.constants';
import { NetworkManagerService } from '../../services/network-manager.service';
import { normalizeNetworkManagerError } from '../../utils/network-errors.utils';

import {
  applyNetworkChange,
  applyNetworkChangeFailure,
  applyNetworkChangeSuccess,
  clearNetworkManager,
  enterNetworkManager,
  loadNetworkOverview,
  loadNetworkOverviewFailure,
  loadNetworkOverviewSuccess,
  runNetworkTooling,
  runNetworkToolingFailure,
  runNetworkToolingStarted,
} from './network-manager.actions';
import {
  selectNetworkManagerAdminMode,
  selectNetworkManagerItemId,
  selectNetworkManagerSubscriptionId,
} from './network-manager.selectors';

function target(store: Store): readonly [Observable<string | null>, Observable<string | null>, Observable<boolean>] {
  return [
    store.select(selectNetworkManagerSubscriptionId),
    store.select(selectNetworkManagerItemId),
    store.select(selectNetworkManagerAdminMode),
  ] as const;
}

export const loadNetworkOverviewOnEnter$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(enterNetworkManager),
      map(() => loadNetworkOverview({})),
    ),
  { functional: true },
);

export const loadNetworkOverview$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(NetworkManagerService)) =>
    actions$.pipe(
      ofType(loadNetworkOverview),
      withLatestFrom(...target(store)),
      filter(([, subscriptionId, itemId]) => !!subscriptionId && !!itemId),
      switchMap(([, subscriptionId, itemId, adminMode]) =>
        service.getOverview(subscriptionId!, itemId!, adminMode).pipe(
          map((overview) => loadNetworkOverviewSuccess({ overview })),
          catchError((error) => of(loadNetworkOverviewFailure({ error: normalizeNetworkManagerError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const runNetworkTooling$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(NetworkManagerService)) =>
    actions$.pipe(
      ofType(runNetworkTooling),
      withLatestFrom(...target(store)),
      filter(([, subscriptionId, itemId]) => !!subscriptionId && !!itemId),
      exhaustMap(([, subscriptionId, itemId, adminMode]) =>
        service.installTooling(subscriptionId!, itemId!, adminMode).pipe(
          map(() => runNetworkToolingStarted()),
          catchError((error) => of(runNetworkToolingFailure({ error: normalizeNetworkManagerError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

/** Changes run one at a time (the server refuses a second one anyway). */
export const applyNetworkChange$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(NetworkManagerService)) =>
    actions$.pipe(
      ofType(applyNetworkChange),
      withLatestFrom(...target(store)),
      filter(([, subscriptionId, itemId]) => !!subscriptionId && !!itemId),
      exhaustMap(([{ change }, subscriptionId, itemId, adminMode]) =>
        service.applyChange(subscriptionId!, itemId!, change, adminMode).pipe(
          map((result) => applyNetworkChangeSuccess({ result, kind: change.type })),
          catchError((error) => of(applyNetworkChangeFailure({ error: normalizeNetworkManagerError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const reloadNetworkOverviewAfterChange$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(applyNetworkChangeSuccess, applyNetworkChangeFailure, runNetworkToolingStarted),
      map(() => loadNetworkOverview({ silent: true })),
    ),
  { functional: true },
);

/** Polls while the tooling installs or a change waits for its rollback. */
export const pollNetworkOverview$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(loadNetworkOverviewSuccess),
      filter(
        ({ overview }) =>
          overview.toolingBusy || overview.changes.some((change) => change.status === 'rollback_pending'),
      ),
      switchMap(() =>
        timer(NETWORK_MANAGER_POLL_MS).pipe(
          map(() => loadNetworkOverview({ silent: true })),
          takeUntil(actions$.pipe(ofType(clearNetworkManager, enterNetworkManager))),
        ),
      ),
    ),
  { functional: true },
);
