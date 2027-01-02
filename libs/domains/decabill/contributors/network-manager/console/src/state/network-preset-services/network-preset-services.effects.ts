import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import {
  catchError,
  exhaustMap,
  filter,
  interval,
  map,
  mergeMap,
  of,
  switchMap,
  takeUntil,
  withLatestFrom,
} from 'rxjs';

import { NETWORK_PRESETS_POLL_MS } from '../../constants/network-manager.constants';
import { networkErrorMessage } from '../../labels/network-errors.labels';
import { NetworkPresetsService } from '../../services/network-presets.service';
import { loadNetworkPresets } from '../network-presets/network-presets.actions';

import {
  assignNetworkPreset,
  changeNetworkPresetServicesFailure,
  changeNetworkPresetServicesSuccess,
  chooseNetworkPresetCustomer,
  closeNetworkPresetServices,
  loadNetworkPresetChoice,
  loadNetworkPresetChoiceSuccess,
  loadNetworkPresetServices,
  loadNetworkPresetServicesFailure,
  loadNetworkPresetServicesSuccess,
  openNetworkPresetServices,
  resumeNetworkPresetRollout,
} from './network-preset-services.actions';
import { selectNetworkFollowsRollout, selectNetworkPresetServicesState } from './network-preset-services.selectors';

export const loadNetworkPresetServicesOnOpen$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(openNetworkPresetServices),
      map(() => loadNetworkPresetServices({ withChoice: true })),
    ),
  { functional: true },
);

/** Admins see the services of the customer whose preset it is, or of the one they have chosen. */
export const loadNetworkPresetServices$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(NetworkPresetsService)) =>
    actions$.pipe(
      ofType(loadNetworkPresetServices),
      withLatestFrom(store.select(selectNetworkPresetServicesState)),
      switchMap(([{ withChoice }, { presetId, adminMode, userId }]) => {
        if (!presetId) return [];

        return service.getPreset(presetId, adminMode).pipe(
          mergeMap((preset) => {
            const customer = adminMode ? (preset.userId ?? userId) : undefined;

            return [
              loadNetworkPresetServicesSuccess({ preset }),
              ...(withChoice && customer !== '' ? [loadNetworkPresetChoice({ userId: customer })] : []),
            ];
          }),
          catchError((error) => of(loadNetworkPresetServicesFailure({ error: networkErrorMessage(error) }))),
          takeUntil(actions$.pipe(ofType(closeNetworkPresetServices))),
        );
      }),
    ),
  { functional: true },
);

export const loadNetworkPresetChoiceOfCustomer$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(chooseNetworkPresetCustomer),
      filter(({ userId }) => userId !== ''),
      map(({ userId }) => loadNetworkPresetChoice({ userId })),
    ),
  { functional: true },
);

export const loadNetworkPresetChoice$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(NetworkPresetsService)) =>
    actions$.pipe(
      ofType(loadNetworkPresetChoice),
      withLatestFrom(store.select(selectNetworkPresetServicesState)),
      switchMap(([{ userId }, { adminMode }]) =>
        service.listServices(adminMode, userId).pipe(
          map((services) => loadNetworkPresetChoiceSuccess({ services })),
          catchError((error) => of(loadNetworkPresetServicesFailure({ error: networkErrorMessage(error) }))),
          takeUntil(actions$.pipe(ofType(closeNetworkPresetServices, chooseNetworkPresetCustomer))),
        ),
      ),
    ),
  { functional: true },
);

/** Follows the rollout while the dialog is open. */
export const pollNetworkPresetServices$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(openNetworkPresetServices),
      switchMap(() =>
        interval(NETWORK_PRESETS_POLL_MS).pipe(
          withLatestFrom(store.select(selectNetworkFollowsRollout)),
          filter(([, isFollowing]) => isFollowing),
          map(() => loadNetworkPresetServices({ withChoice: false })),
          takeUntil(actions$.pipe(ofType(closeNetworkPresetServices))),
        ),
      ),
    ),
  { functional: true },
);

export const assignNetworkPreset$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(NetworkPresetsService)) =>
    actions$.pipe(
      ofType(assignNetworkPreset),
      withLatestFrom(store.select(selectNetworkPresetServicesState)),
      exhaustMap(([{ services }, { presetId, adminMode }]) =>
        presetId
          ? service.assignPreset(presetId, services, adminMode).pipe(
              map(({ assigned, skipped }) =>
                changeNetworkPresetServicesSuccess({ outcome: { type: 'assigned', assigned, skipped } }),
              ),
              catchError((error) => of(changeNetworkPresetServicesFailure({ error: networkErrorMessage(error) }))),
              takeUntil(actions$.pipe(ofType(closeNetworkPresetServices))),
            )
          : [],
      ),
    ),
  { functional: true },
);

export const resumeNetworkPresetRollout$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(NetworkPresetsService)) =>
    actions$.pipe(
      ofType(resumeNetworkPresetRollout),
      withLatestFrom(store.select(selectNetworkPresetServicesState)),
      exhaustMap(([, { presetId, adminMode }]) =>
        presetId
          ? service.resumeRollout(presetId, adminMode).pipe(
              map(() => changeNetworkPresetServicesSuccess({ outcome: { type: 'resumed' } })),
              catchError((error) => of(changeNetworkPresetServicesFailure({ error: networkErrorMessage(error) }))),
              takeUntil(actions$.pipe(ofType(closeNetworkPresetServices))),
            )
          : [],
      ),
    ),
  { functional: true },
);

/** The list of the presets counts their services. */
export const reloadAfterNetworkPresetServicesChange$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(changeNetworkPresetServicesSuccess),
      mergeMap(({ outcome }) => [
        loadNetworkPresetServices({ withChoice: outcome.type === 'assigned' }),
        loadNetworkPresets({}),
      ]),
    ),
  { functional: true },
);
