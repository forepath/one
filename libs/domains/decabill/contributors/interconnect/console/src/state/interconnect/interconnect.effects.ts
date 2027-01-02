import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { type Action, Store } from '@ngrx/store';
import { catchError, exhaustMap, filter, map, mergeMap, of, switchMap, takeUntil, timer, withLatestFrom } from 'rxjs';

import { INTERCONNECT_POLL_MS } from '../../constants/interconnect-initial-state.constants';
import { normalizeInterconnectError } from '../../labels/interconnect-errors.labels';
import { InterconnectService } from '../../services/interconnect.service';
import type { InterconnectState } from '../../types/interconnect-state.types';
import type { InterconnectNetworkSection } from '../../types/interconnect.types';
import {
  interconnectDetailNeedsPolling,
  interconnectServiceNeedsPolling,
} from '../../utils/interconnect-polling.utils';

import {
  clearInterconnect,
  closeInterconnectNetwork,
  enterInterconnectNetworks,
  enterInterconnectService,
  leaveInterconnectService,
  loadInterconnectNetwork,
  loadInterconnectNetworkFailure,
  loadInterconnectNetworks,
  loadInterconnectNetworksFailure,
  loadInterconnectNetworksSuccess,
  loadInterconnectNetworkSuccess,
  loadInterconnectSection,
  loadInterconnectSectionFailure,
  loadInterconnectSectionSuccess,
  loadInterconnectServiceOverview,
  loadInterconnectServiceOverviewFailure,
  loadInterconnectServiceOverviewSuccess,
  openInterconnectNetwork,
  runInterconnectMutation,
  runInterconnectMutationFailure,
  runInterconnectMutationSuccess,
} from './interconnect.actions';
import { selectInterconnectState } from './interconnect.selectors';

/** Sections a write touches (reloaded after it, when already loaded). */
const RELOADED_SECTIONS: readonly InterconnectNetworkSection[] = ['policy', 'routing', 'peerings', 'history'];

function reloadsAfter(type: string, context: 'network' | 'service', state: InterconnectState): Action[] {
  if (type === 'serviceRefresh') return [];

  const actions: Action[] = [];

  if (state.service.itemId && (context === 'service' || type === 'removeMember' || type === 'addServerMember')) {
    actions.push(loadInterconnectServiceOverview({ silent: true }));
  }

  if (type === 'serviceRetry') return actions;

  if (state.list) actions.push(loadInterconnectNetworks({ silent: true }));

  if (state.networkId) {
    actions.push(loadInterconnectNetwork({ silent: true }));

    for (const section of RELOADED_SECTIONS) {
      if (state.sections[section]) actions.push(loadInterconnectSection({ section, silent: true }));
    }
  }

  return actions;
}

export const loadInterconnectNetworksOnEnter$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(enterInterconnectNetworks),
      map(({ query }) => loadInterconnectNetworks({ query })),
    ),
  { functional: true },
);

export const loadInterconnectNetworks$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(InterconnectService)) =>
    actions$.pipe(
      ofType(loadInterconnectNetworks),
      withLatestFrom(store.select(selectInterconnectState)),
      switchMap(([, state]) =>
        service.listNetworks(state.adminMode, state.query).pipe(
          map((list) => loadInterconnectNetworksSuccess({ list })),
          catchError((error) => of(loadInterconnectNetworksFailure({ error: normalizeInterconnectError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const loadInterconnectNetworkOnOpen$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(openInterconnectNetwork),
      map(() => loadInterconnectNetwork({})),
    ),
  { functional: true },
);

export const loadInterconnectNetwork$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(InterconnectService)) =>
    actions$.pipe(
      ofType(loadInterconnectNetwork),
      withLatestFrom(store.select(selectInterconnectState)),
      filter(([, state]) => !!state.networkId),
      switchMap(([, state]) =>
        service.getNetwork(state.networkId!, state.adminMode).pipe(
          map((detail) => loadInterconnectNetworkSuccess({ detail })),
          catchError((error) => of(loadInterconnectNetworkFailure({ error: normalizeInterconnectError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

/** Sections load independently (one tab at a time, but a reload after a write may ask for several). */
export const loadInterconnectSection$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(InterconnectService)) =>
    actions$.pipe(
      ofType(loadInterconnectSection),
      withLatestFrom(store.select(selectInterconnectState)),
      filter(([, state]) => !!state.networkId),
      mergeMap(([{ section }, state]) =>
        service.getSection(state.networkId!, section, state.adminMode).pipe(
          map((data) => loadInterconnectSectionSuccess({ section, data } as never)),
          catchError((error) =>
            of(loadInterconnectSectionFailure({ section, error: normalizeInterconnectError(error) })),
          ),
        ),
      ),
    ),
  { functional: true },
);

export const loadInterconnectServiceOnEnter$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(enterInterconnectService),
      map(() => loadInterconnectServiceOverview({})),
    ),
  { functional: true },
);

export const loadInterconnectServiceOverview$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(InterconnectService)) =>
    actions$.pipe(
      ofType(loadInterconnectServiceOverview),
      withLatestFrom(store.select(selectInterconnectState)),
      filter(([, state]) => !!state.service.subscriptionId && !!state.service.itemId),
      switchMap(([, state]) =>
        service.getServiceOverview(state.service.subscriptionId!, state.service.itemId!, state.service.adminMode).pipe(
          map((overview) => loadInterconnectServiceOverviewSuccess({ overview })),
          catchError((error) =>
            of(loadInterconnectServiceOverviewFailure({ error: normalizeInterconnectError(error) })),
          ),
        ),
      ),
    ),
  { functional: true },
);

/** Writes run one at a time (a second click while one runs is ignored). */
export const runInterconnectMutation$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(InterconnectService)) =>
    actions$.pipe(
      ofType(runInterconnectMutation),
      withLatestFrom(store.select(selectInterconnectState)),
      exhaustMap(([{ mutation, context }, state]) => {
        const scope = context ?? 'network';
        const adminMode = scope === 'service' ? state.service.adminMode : state.adminMode;
        const target =
          state.service.subscriptionId && state.service.itemId
            ? { subscriptionId: state.service.subscriptionId, itemId: state.service.itemId }
            : null;

        return service.mutate(mutation, adminMode, target).pipe(
          map((result) => runInterconnectMutationSuccess({ mutation, context: scope, result: result ?? null })),
          catchError((error) =>
            of(runInterconnectMutationFailure({ mutation, context: scope, error: normalizeInterconnectError(error) })),
          ),
        );
      }),
    ),
  { functional: true },
);

/** After a write (or a failed one: the server may have changed anyway) the affected views reload silently. */
export const reloadInterconnectAfterMutation$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(runInterconnectMutationSuccess, runInterconnectMutationFailure),
      withLatestFrom(store.select(selectInterconnectState)),
      mergeMap(([{ mutation, context }, state]) => reloadsAfter(mutation.type, context, state)),
    ),
  { functional: true },
);

/** Polls the open network while members join / leave or links are pending. */
export const pollInterconnectNetwork$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(loadInterconnectNetworkSuccess),
      filter(({ detail }) => interconnectDetailNeedsPolling(detail)),
      switchMap(() =>
        timer(INTERCONNECT_POLL_MS).pipe(
          map(() => loadInterconnectNetwork({ silent: true })),
          takeUntil(actions$.pipe(ofType(closeInterconnectNetwork, openInterconnectNetwork, clearInterconnect))),
        ),
      ),
    ),
  { functional: true },
);

/** Polls the service tab while the tooling installs, the Network Manager gets ready or memberships settle. */
export const pollInterconnectService$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(loadInterconnectServiceOverviewSuccess),
      filter(({ overview }) => interconnectServiceNeedsPolling(overview)),
      switchMap(() =>
        timer(INTERCONNECT_POLL_MS).pipe(
          map(() => loadInterconnectServiceOverview({ silent: true })),
          takeUntil(actions$.pipe(ofType(leaveInterconnectService, enterInterconnectService, clearInterconnect))),
        ),
      ),
    ),
  { functional: true },
);
