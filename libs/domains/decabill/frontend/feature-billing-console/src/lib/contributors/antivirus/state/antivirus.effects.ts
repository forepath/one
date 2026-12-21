import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import {
  catchError,
  filter,
  map,
  mergeMap,
  of,
  switchMap,
  takeUntil,
  timer,
  withLatestFrom,
  type Observable,
} from 'rxjs';

import { AntivirusService } from '../antivirus.service';
import type { AntivirusRequest } from '../antivirus.types';

import {
  antivirusRequestFailure,
  antivirusRequestSuccess,
  clearAntivirus,
  enterAntivirus,
  loadAntivirusOverview,
  loadAntivirusOverviewFailure,
  loadAntivirusOverviewSuccess,
  loadAntivirusQuarantine,
  loadAntivirusQuarantineFailure,
  loadAntivirusQuarantineSuccess,
  loadAntivirusScan,
  loadAntivirusScanFailure,
  loadAntivirusScanSuccess,
  runAntivirusRequest,
  selectAntivirusSection,
} from './antivirus.actions';
import {
  selectAntivirusAdminMode,
  selectAntivirusItemId,
  selectAntivirusSelection,
  selectAntivirusSetupRunning,
  selectAntivirusSubscriptionId,
} from './antivirus.selectors';

/** Status poll while a scan, an install or a removal runs. */
export const ANTIVIRUS_BUSY_POLL_MS = 15_000;
/** Detail poll of a running scan (log tail). */
export const ANTIVIRUS_SCAN_POLL_MS = 10_000;

/** HTTP errors carry the API message in `error.message`; everything else falls back to a generic text. */
export function normalizeAntivirusError(error: unknown): string {
  const apiMessage = (error as { error?: { message?: unknown } })?.error?.message;

  if (typeof apiMessage === 'string' && apiMessage.trim()) return apiMessage;

  if (Array.isArray(apiMessage) && typeof apiMessage[0] === 'string') return apiMessage[0];

  if (error instanceof Error) return error.message;

  return $localize`:@@featureAntivirus-unexpectedError:An unexpected error occurred`;
}

/** Emits each action with the open service (actions without one are dropped). */
function withTarget<T>(store: Store, source: Observable<T>): Observable<[T, string, string, boolean]> {
  return source.pipe(
    withLatestFrom(
      store.select(selectAntivirusSubscriptionId),
      store.select(selectAntivirusItemId),
      store.select(selectAntivirusAdminMode),
    ),
    filter((entry): entry is [T, string, string, boolean] => !!entry[1] && !!entry[2]),
  );
}

export const loadAntivirusOnEnter$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(enterAntivirus),
      map(() => loadAntivirusOverview({})),
    ),
  { functional: true },
);

export const loadAntivirusOverview$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(AntivirusService)) =>
    withTarget(store, actions$.pipe(ofType(loadAntivirusOverview))).pipe(
      switchMap(([, subscriptionId, itemId, adminMode]) =>
        service.getOverview(subscriptionId, itemId, adminMode).pipe(
          map((overview) => loadAntivirusOverviewSuccess({ overview })),
          catchError((error) => of(loadAntivirusOverviewFailure({ error: normalizeAntivirusError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

/** Opening a scan loads its details, opening the quarantine lists it. */
export const loadAntivirusSectionOnSelect$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(selectAntivirusSection),
      filter(({ selection }) => selection?.type === 'scan' || selection?.type === 'quarantine'),
      map(({ selection }) =>
        selection?.type === 'scan' ? loadAntivirusScan({ scanId: selection.id }) : loadAntivirusQuarantine({}),
      ),
    ),
  { functional: true },
);

export const loadAntivirusScan$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(AntivirusService)) =>
    withTarget(store, actions$.pipe(ofType(loadAntivirusScan))).pipe(
      switchMap(([{ scanId }, subscriptionId, itemId, adminMode]) =>
        service.getScan(subscriptionId, itemId, scanId, adminMode).pipe(
          map((scan) => loadAntivirusScanSuccess({ scan })),
          catchError((error) => of(loadAntivirusScanFailure({ error: normalizeAntivirusError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const loadAntivirusQuarantine$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(AntivirusService)) =>
    withTarget(store, actions$.pipe(ofType(loadAntivirusQuarantine))).pipe(
      switchMap(([, subscriptionId, itemId, adminMode]) =>
        service.listQuarantine(subscriptionId, itemId, adminMode).pipe(
          map((response) => loadAntivirusQuarantineSuccess({ entries: response.entries })),
          catchError((error) => of(loadAntivirusQuarantineFailure({ error: normalizeAntivirusError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

/** While a scan, an install or a removal runs, the status reloads every 15 seconds. */
export const pollAntivirusWhileBusy$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(loadAntivirusOverviewSuccess, loadAntivirusOverviewFailure, antivirusRequestSuccess),
      withLatestFrom(store.select(selectAntivirusSetupRunning)),
      filter(([action, setupRunning]) => {
        if (action.type === loadAntivirusOverviewSuccess.type) {
          return setupRunning || action.overview.scans.some((scan) => scan.status === 'running');
        }

        return setupRunning;
      }),
      switchMap(() =>
        timer(ANTIVIRUS_BUSY_POLL_MS).pipe(
          map(() => loadAntivirusOverview({ silent: true })),
          takeUntil(actions$.pipe(ofType(clearAntivirus, enterAntivirus, loadAntivirusOverview))),
        ),
      ),
    ),
  { functional: true },
);

/** A running scan in the details column reloads every 10 seconds (log tail, result). */
export const pollAntivirusRunningScan$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(loadAntivirusScanSuccess),
      filter(({ scan }) => scan.status === 'running'),
      switchMap(({ scan }) =>
        timer(ANTIVIRUS_SCAN_POLL_MS).pipe(
          mergeMap(() => [
            loadAntivirusScan({ scanId: scan.id, silent: true }),
            loadAntivirusOverview({ silent: true }),
          ]),
          takeUntil(actions$.pipe(ofType(clearAntivirus, enterAntivirus, selectAntivirusSection))),
        ),
      ),
    ),
  { functional: true },
);

function runRequest(
  service: AntivirusService,
  subscriptionId: string,
  itemId: string,
  adminMode: boolean,
  request: AntivirusRequest,
) {
  switch (request.kind) {
    case 'startScan':
      return service
        .startScan(subscriptionId, itemId, request.input, adminMode)
        .pipe(map((scan) => antivirusRequestSuccess({ request, scanId: scan.id })));
    case 'cancelScan':
      return service
        .cancelScan(subscriptionId, itemId, request.scanId, adminMode)
        .pipe(map(() => antivirusRequestSuccess({ request })));
    case 'finding':
      return service
        .handleFinding(subscriptionId, itemId, request.scanId, request.findingId, request.action, adminMode)
        .pipe(map(() => antivirusRequestSuccess({ request })));
    case 'quarantine':
      return service
        .handleQuarantineEntry(subscriptionId, itemId, request.entryId, request.action, adminMode)
        .pipe(map(() => antivirusRequestSuccess({ request })));
    case 'updateSignatures':
      return service.updateSignatures(subscriptionId, itemId, adminMode).pipe(
        map((response) =>
          response.ok
            ? antivirusRequestSuccess({
                request,
                notice: $localize`:@@featureAntivirus-signaturesUpdated:Signatures are up to date.`,
              })
            : antivirusRequestFailure({
                error: $localize`:@@featureAntivirus-signatureUpdateFailed:The signature update failed. Output: ${response.output.trim().split('\n').slice(-3).join(' ')}:output:`,
              }),
        ),
      );
    case 'schedule':
      return service
        .setSchedule(subscriptionId, itemId, request.input, adminMode)
        .pipe(
          map(() =>
            antivirusRequestSuccess({ request, notice: $localize`:@@featureAntivirus-scheduleSaved:Schedule saved.` }),
          ),
        );
    case 'settings':
      return service
        .updateSettings(subscriptionId, itemId, request.input, adminMode)
        .pipe(
          map(() =>
            antivirusRequestSuccess({ request, notice: $localize`:@@featureAntivirus-settingsSaved:Settings saved.` }),
          ),
        );
    case 'install':
      return service.install(subscriptionId, itemId, adminMode).pipe(map(() => antivirusRequestSuccess({ request })));
  }
}

export const runAntivirusRequest$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(AntivirusService)) =>
    withTarget(store, actions$.pipe(ofType(runAntivirusRequest))).pipe(
      mergeMap(([{ request }, subscriptionId, itemId, adminMode]) =>
        runRequest(service, subscriptionId, itemId, adminMode, request).pipe(
          catchError((error) => of(antivirusRequestFailure({ error: normalizeAntivirusError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

/** After an action: status and scans reload; the open scan or quarantine as well. */
export const reloadAntivirusAfterRequest$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(antivirusRequestSuccess),
      withLatestFrom(store.select(selectAntivirusSelection)),
      mergeMap(([, selection]) => {
        const reloads: ReturnType<
          typeof loadAntivirusOverview | typeof loadAntivirusScan | typeof loadAntivirusQuarantine
        >[] = [loadAntivirusOverview({ silent: true })];

        if (selection?.type === 'scan') {
          reloads.push(loadAntivirusScan({ scanId: selection.id, silent: true }));
        }

        if (selection?.type === 'quarantine') {
          reloads.push(loadAntivirusQuarantine({ silent: true }));
        }

        return reloads;
      }),
    ),
  { functional: true },
);
