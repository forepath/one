import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import {
  EMPTY,
  catchError,
  exhaustMap,
  filter,
  map,
  mergeMap,
  of,
  switchMap,
  takeUntil,
  timer,
  withLatestFrom,
} from 'rxjs';

import { UpdateManagerService } from '../update-manager.service';

import {
  clearUpdateManager,
  enterUpdateManager,
  loadHistory,
  loadHistoryFailure,
  loadHistorySuccess,
  loadOverview,
  loadOverviewFailure,
  loadOverviewSuccess,
  loadRunDetail,
  loadRunDetailFailure,
  loadRunDetailSuccess,
  loadRuns,
  loadRunsFailure,
  loadRunsSuccess,
  pollRun,
  pollRunFailure,
  pollRunSuccess,
  reboot,
  rebootScheduled,
  select,
  startTask,
  taskFailure,
  taskStarted,
} from './update-manager.actions';
import {
  selectUpdateManagerAdminMode,
  selectUpdateManagerHistory,
  selectUpdateManagerItemId,
  selectUpdateManagerOverview,
  selectUpdateManagerSubscriptionId,
} from './update-manager.selectors';

/** A running task is checked this often (its output streams into the open detail). */
export const UPDATE_MANAGER_RUN_POLL_MS = 4_000;

/** HTTP errors carry the API message in `error.message`; everything else falls back to a generic text. */
export function normalizeUpdateManagerError(error: unknown): string {
  const apiMessage = (error as { error?: { message?: unknown } })?.error?.message;

  if (typeof apiMessage === 'string' && apiMessage.trim()) return apiMessage;

  if (Array.isArray(apiMessage) && typeof apiMessage[0] === 'string') return apiMessage[0];

  if (error instanceof Error) return error.message;

  if (typeof error === 'string') return error;

  return $localize`:@@featureUpdateManager-unexpectedError:An unexpected error occurred`;
}

function context(store: Store) {
  return [
    store.select(selectUpdateManagerSubscriptionId),
    store.select(selectUpdateManagerItemId),
    store.select(selectUpdateManagerAdminMode),
  ] as const;
}

export const loadUpdateManagerOnEnter$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(enterUpdateManager),
      switchMap(() => [loadOverview({}), loadRuns({})]),
    ),
  { functional: true },
);

export const loadUpdateManagerOverview$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(UpdateManagerService)) =>
    actions$.pipe(
      ofType(loadOverview),
      withLatestFrom(...context(store)),
      filter(([, subscriptionId, itemId]) => !!subscriptionId && !!itemId),
      switchMap(([, subscriptionId, itemId, adminMode]) =>
        service.getOverview(subscriptionId!, itemId!, adminMode).pipe(
          map((overview) => loadOverviewSuccess({ overview })),
          catchError((error) => of(loadOverviewFailure({ error: normalizeUpdateManagerError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const loadUpdateManagerRuns$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(UpdateManagerService)) =>
    actions$.pipe(
      ofType(loadRuns),
      withLatestFrom(...context(store)),
      filter(([, subscriptionId, itemId]) => !!subscriptionId && !!itemId),
      switchMap(([, subscriptionId, itemId, adminMode]) =>
        service.listRuns(subscriptionId!, itemId!, adminMode).pipe(
          map(({ runs }) => loadRunsSuccess({ runs })),
          catchError((error) => of(loadRunsFailure({ error: normalizeUpdateManagerError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

/** The system package manager shows the host's package transactions: loaded once when it opens. */
export const loadUpdateManagerHistoryOnSelect$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(select),
      withLatestFrom(store.select(selectUpdateManagerOverview), store.select(selectUpdateManagerHistory)),
      filter(
        ([{ selection }, overview, history]) =>
          selection?.type === 'manager' && selection.id === overview?.systemManager && history === null,
      ),
      map(() => loadHistory()),
    ),
  { functional: true },
);

export const loadUpdateManagerHistory$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(UpdateManagerService)) =>
    actions$.pipe(
      ofType(loadHistory),
      withLatestFrom(...context(store)),
      filter(([, subscriptionId, itemId]) => !!subscriptionId && !!itemId),
      switchMap(([, subscriptionId, itemId, adminMode]) =>
        service.getHistory(subscriptionId!, itemId!, adminMode).pipe(
          map(({ entries }) => loadHistorySuccess({ entries })),
          catchError((error) => of(loadHistoryFailure({ error: normalizeUpdateManagerError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const loadUpdateManagerRunDetailOnSelect$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(select),
      filter(({ selection }) => selection?.type === 'run'),
      map(({ selection }) => loadRunDetail({ runId: selection!.id })),
    ),
  { functional: true },
);

export const loadUpdateManagerRunDetail$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(UpdateManagerService)) =>
    actions$.pipe(
      ofType(loadRunDetail),
      withLatestFrom(...context(store)),
      filter(([, subscriptionId, itemId]) => !!subscriptionId && !!itemId),
      switchMap(([{ runId }, subscriptionId, itemId, adminMode]) =>
        service.getRun(subscriptionId!, itemId!, runId, adminMode).pipe(
          map((run) => loadRunDetailSuccess({ run })),
          catchError((error) => of(loadRunDetailFailure({ error: normalizeUpdateManagerError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

/**
 * One polling loop for the running task: started by a new task, by a run list with a running task or by a check that
 * found it still running; a new trigger replaces the loop. Leaving the tab ends it.
 */
export const pollUpdateManagerActiveRun$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(taskStarted, loadRunsSuccess, pollRunSuccess, loadRunDetailSuccess),
      map((action) => {
        if (action.type === taskStarted.type) return action.run.id;

        if (action.type === loadRunsSuccess.type)
          return action.runs.find((run) => run.status === 'running')?.id ?? null;

        // A finished run (opened from the list, or done) does not end the loop: the run list decides that.
        return action.run.status === 'running' ? action.run.id : undefined;
      }),
      filter((runId): runId is string | null => runId !== undefined),
      switchMap((runId) =>
        runId
          ? timer(UPDATE_MANAGER_RUN_POLL_MS).pipe(
              map(() => pollRun({ runId })),
              takeUntil(actions$.pipe(ofType(clearUpdateManager, enterUpdateManager))),
            )
          : EMPTY,
      ),
    ),
  { functional: true },
);

export const pollUpdateManagerRun$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(UpdateManagerService)) =>
    actions$.pipe(
      ofType(pollRun),
      withLatestFrom(...context(store)),
      filter(([, subscriptionId, itemId]) => !!subscriptionId && !!itemId),
      switchMap(([{ runId }, subscriptionId, itemId, adminMode]) =>
        service.getRun(subscriptionId!, itemId!, runId, adminMode).pipe(
          map((run) => pollRunSuccess({ run })),
          catchError(() => of(pollRunFailure({ runId }))),
        ),
      ),
    ),
  { functional: true },
);

/** A poll failure (e.g. a reboot in progress) retries later instead of ending the loop. */
export const retryUpdateManagerPollAfterFailure$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(pollRunFailure),
      switchMap(({ runId }) =>
        timer(UPDATE_MANAGER_RUN_POLL_MS * 3).pipe(
          map(() => pollRun({ runId })),
          takeUntil(actions$.pipe(ofType(clearUpdateManager, enterUpdateManager, taskStarted))),
        ),
      ),
    ),
  { functional: true },
);

/** A task that ended changed the host: the package state and the task list are read again. */
export const reloadUpdateManagerAfterRunFinished$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(pollRunSuccess),
      filter(({ run }) => run.status !== 'running'),
      mergeMap(() => [loadOverview({ silent: true }), loadRuns({ silent: true })]),
    ),
  { functional: true },
);

export const startUpdateManagerTask$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(UpdateManagerService)) =>
    actions$.pipe(
      ofType(startTask),
      withLatestFrom(...context(store)),
      filter(([, subscriptionId, itemId]) => !!subscriptionId && !!itemId),
      exhaustMap(([{ request }, subscriptionId, itemId, adminMode]) =>
        service.startTask(subscriptionId!, itemId!, request, adminMode).pipe(
          map((run) => taskStarted({ run })),
          catchError((error) => of(taskFailure({ error: normalizeUpdateManagerError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const rebootUpdateManagerHost$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(UpdateManagerService)) =>
    actions$.pipe(
      ofType(reboot),
      withLatestFrom(...context(store)),
      filter(([, subscriptionId, itemId]) => !!subscriptionId && !!itemId),
      exhaustMap(([, subscriptionId, itemId, adminMode]) =>
        service.reboot(subscriptionId!, itemId!, adminMode).pipe(
          mergeMap(({ scheduledAt }) => [rebootScheduled({ scheduledAt }), loadRuns({ silent: true })]),
          catchError((error) => of(taskFailure({ error: normalizeUpdateManagerError(error) }))),
        ),
      ),
    ),
  { functional: true },
);
