import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import {
  catchError,
  filter,
  groupBy,
  interval,
  map,
  mergeMap,
  type Observable,
  of,
  switchMap,
  takeUntil,
  withLatestFrom,
} from 'rxjs';

import { ALERTS_POLL_MS } from '../../constants/alert-manager.constants';
import { alertErrorMessage } from '../../labels/alert-errors.labels';
import { AlertManagerService } from '../../services/alert-manager.service';
import type { AlertListRequest, AlertMutation } from '../../types/alert-manager-state.types';
import type { AlertChannel } from '../../types/alert-manager.types';

import {
  clearAlertLists,
  clearAlertManager,
  enterAlertService,
  loadAlertList,
  loadAlertListFailure,
  loadAlertListSuccess,
  loadAlertOverview,
  loadAlertOverviewFailure,
  loadAlertOverviewSuccess,
  runAlertMutation,
  runAlertMutationFailure,
  runAlertMutationSuccess,
} from './alert-manager.actions';
import { selectAlertManagerState } from './alert-manager.selectors';

interface AlertPage {
  items: readonly unknown[];
  total: number;
}

const counted = (rows$: Observable<readonly unknown[]>): Observable<AlertPage> =>
  rows$.pipe(map((items) => ({ items, total: items.length })));

function requestList(service: AlertManagerService, request: AlertListRequest): Observable<AlertPage> {
  const { adminMode } = request;

  switch (request.kind) {
    case 'channels':
      return counted(service.listChannels(adminMode, request.userId));
    case 'presets':
      return counted(service.listPresets(adminMode, request.userId));
    case 'services':
      return counted(service.listServices(adminMode, request.userId));
    case 'datasets':
      return counted(service.listDatasets(request.service, adminMode));
    case 'incidents':
      return service.listIncidents(request.query, adminMode);
  }
}

const withoutChannel = (request$: Observable<unknown>): Observable<null> => request$.pipe(map(() => null));

function requestMutation(
  service: AlertManagerService,
  mutation: AlertMutation,
  adminMode: boolean,
): Observable<AlertChannel | null> {
  switch (mutation.type) {
    case 'saveRule':
      return withoutChannel(service.saveRule(mutation.service, mutation.ruleId, mutation.rule, adminMode));
    case 'deleteRule':
      return withoutChannel(service.deleteRule(mutation.service, mutation.ruleId, adminMode));
    case 'setRuleEnabled':
      return withoutChannel(service.setRuleEnabled(mutation.service, mutation.ruleId, mutation.enabled, adminMode));
    case 'muteRule':
      return withoutChannel(service.muteRule(mutation.service, mutation.ruleId, mutation.minutes, adminMode));
    case 'createChannel':
      return service.createChannel(mutation.channel, adminMode);
    case 'updateChannel':
      return service.updateChannel(mutation.channelId, mutation.channel, adminMode);
    case 'deleteChannel':
      return withoutChannel(service.deleteChannel(mutation.channelId, adminMode));
    case 'setDefaultChannel':
      return service.setDefaultChannel(mutation.channelId, adminMode);
    case 'requestCode':
      return service.requestCode(mutation.channelId, adminMode);
    case 'confirmChannel':
      return service.confirmChannel(mutation.channelId, mutation.code, adminMode);
    case 'rotateSecret':
      return service.rotateSecret(mutation.channelId, adminMode);
    case 'testChannel':
      return withoutChannel(service.testChannel(mutation.channelId, adminMode));
    case 'savePreset':
      return withoutChannel(service.savePreset(mutation.presetId, mutation.preset, adminMode));
    case 'deletePreset':
      return withoutChannel(service.deletePreset(mutation.presetId, mutation.keepRules, adminMode));
    case 'assignPreset':
      return withoutChannel(service.assignPreset(mutation.presetId, mutation.itemIds, adminMode));
    case 'applyPresetUpdate':
      return withoutChannel(service.applyPresetUpdate(mutation.presetId, mutation.itemId, adminMode));
    case 'detachPreset':
      return withoutChannel(service.detachPreset(mutation.presetId, mutation.itemId, mutation.keepRules, adminMode));
    case 'changePresetServices':
      return withoutChannel(service.changePresetServices(mutation.presetId, mutation, adminMode));
  }
}

/** Loads the service and keeps it current while its tab is open. */
export const loadAlertOverviewOnEnter$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(enterAlertService),
      map(() => loadAlertOverview()),
    ),
  { functional: true },
);

export const pollAlertOverview$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(enterAlertService),
      switchMap(() =>
        interval(ALERTS_POLL_MS).pipe(
          map(() => loadAlertOverview()),
          takeUntil(actions$.pipe(ofType(clearAlertManager))),
        ),
      ),
    ),
  { functional: true },
);

export const loadAlertOverview$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(AlertManagerService)) =>
    actions$.pipe(
      ofType(loadAlertOverview),
      withLatestFrom(store.select(selectAlertManagerState)),
      switchMap(([, state]) =>
        state.service
          ? service.getOverview(state.service, state.adminMode).pipe(
              map((overview) => loadAlertOverviewSuccess({ overview })),
              catchError((error: unknown) => of(loadAlertOverviewFailure({ error: alertErrorMessage(error) }))),
              takeUntil(actions$.pipe(ofType(clearAlertManager))),
            )
          : [],
      ),
    ),
  { functional: true },
);

/** A newer request for the same list replaces the older one. */
export const loadAlertList$ = createEffect(
  (actions$ = inject(Actions), service = inject(AlertManagerService)) =>
    actions$.pipe(
      ofType(loadAlertList),
      groupBy(({ request }) => request.kind),
      mergeMap((ofKind$) =>
        ofKind$.pipe(
          switchMap(({ request }) =>
            requestList(service, request).pipe(
              map(({ items, total }) => loadAlertListSuccess({ kind: ofKind$.key, items, total })),
              catchError((error: unknown) =>
                of(loadAlertListFailure({ kind: ofKind$.key, error: alertErrorMessage(error) })),
              ),
              takeUntil(
                actions$.pipe(
                  ofType(clearAlertLists, clearAlertManager),
                  filter((action) => action.type === clearAlertManager.type || action.kinds.includes(ofKind$.key)),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  { functional: true },
);

export const runAlertMutation$ = createEffect(
  (actions$ = inject(Actions), service = inject(AlertManagerService)) =>
    actions$.pipe(
      ofType(runAlertMutation),
      mergeMap(({ requestId, mutation, adminMode }) =>
        requestMutation(service, mutation, adminMode).pipe(
          map((channel) => runAlertMutationSuccess({ requestId, channel })),
          catchError((error: unknown) => of(runAlertMutationFailure({ requestId, error: alertErrorMessage(error) }))),
        ),
      ),
    ),
  { functional: true },
);
