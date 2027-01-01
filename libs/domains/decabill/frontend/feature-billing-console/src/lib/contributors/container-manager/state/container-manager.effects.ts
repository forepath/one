import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { catchError, filter, map, of, switchMap, takeUntil, timer, withLatestFrom } from 'rxjs';

import { ContainerManagerService } from '../container-manager.service';
import { knownContainersError } from '../swarms/container-swarms.labels';

import {
  clearContainerManager,
  loadComposeFilesFailure,
  loadComposeFilesSuccess,
  openComposeEditor,
  redeployCompose,
  removeCompose,
  saveCompose,
  enterContainerManager,
  installDocker,
  installDockerFailure,
  installDockerStarted,
  loadLogs,
  loadLogsFailure,
  loadLogsSuccess,
  loadResources,
  loadResourcesFailure,
  loadResourcesSuccess,
  loadStatsHistory,
  loadStatsHistoryFailure,
  loadStatsHistorySuccess,
  removeResource,
  resourceActionFailure,
  resourceActionSuccess,
  runContainerAction,
  selectResource,
  setStatsHistoryRange,
} from './container-manager.actions';
import {
  selectContainerManagerAdminMode,
  selectContainerManagerItemId,
  selectContainerManagerSelectedContainerId,
  selectContainerManagerStatsHistoryRange,
  selectContainerManagerSubscriptionId,
} from './container-manager.selectors';

const LOG_POLL_INTERVAL_MS = 4_000;
const STATS_HISTORY_POLL_INTERVAL_MS = 30_000;
const DOCKER_INSTALL_POLL_MS = 20_000;

/** HTTP errors carry the API message in `error.message`; everything else falls back to a generic text. */
export function normalizeContainerManagerError(error: unknown): string {
  const known = knownContainersError(error);

  if (known) return known;

  const apiMessage = (error as { error?: { message?: unknown } })?.error?.message;

  if (typeof apiMessage === 'string' && apiMessage.trim()) return apiMessage;

  if (Array.isArray(apiMessage) && typeof apiMessage[0] === 'string') return apiMessage[0];

  if (error instanceof Error) return error.message;

  if (typeof error === 'string') return error;

  if (error && typeof error === 'object' && 'message' in error) return String(error.message);

  return 'An unexpected error occurred';
}

export const loadResourcesOnEnter$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(enterContainerManager),
      map(() => loadResources({})),
    ),
  { functional: true },
);

export const loadContainerManagerResources$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(ContainerManagerService)) =>
    actions$.pipe(
      ofType(loadResources),
      withLatestFrom(
        store.select(selectContainerManagerSubscriptionId),
        store.select(selectContainerManagerItemId),
        store.select(selectContainerManagerAdminMode),
      ),
      filter(([, subscriptionId, itemId]) => !!subscriptionId && !!itemId),
      switchMap(([, subscriptionId, itemId, adminMode]) =>
        service.listResources(subscriptionId!, itemId!, adminMode).pipe(
          map((response) => loadResourcesSuccess({ response })),
          catchError((error) => {
            const body = (error as { error?: { code?: unknown; installing?: unknown } })?.error;
            const dockerMissing =
              body?.code === 'DOCKER_NOT_INSTALLED' ? { installing: body.installing === true } : undefined;

            return of(loadResourcesFailure({ error: normalizeContainerManagerError(error), dockerMissing }));
          }),
        ),
      ),
    ),
  { functional: true },
);

/** Opening a container loads its history and logs. */
export const loadContainerDetailsOnSelect$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(selectResource),
      filter(({ ref }) => ref?.type === 'container'),
      withLatestFrom(store.select(selectContainerManagerAdminMode)),
      switchMap(([{ ref }, adminMode]) => [
        loadStatsHistory({ containerId: ref!.id, adminMode }),
        loadLogs({ containerId: ref!.id, adminMode }),
      ]),
    ),
  { functional: true },
);

/** A new range reloads the history of the selected container. */
export const reloadStatsHistoryOnRange$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(setStatsHistoryRange),
      withLatestFrom(store.select(selectContainerManagerSelectedContainerId)),
      filter(([, containerId]) => !!containerId),
      map(([{ adminMode }, containerId]) => loadStatsHistory({ containerId: containerId!, adminMode })),
    ),
  { functional: true },
);

export const loadContainerManagerStatsHistory$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(ContainerManagerService)) =>
    actions$.pipe(
      ofType(loadStatsHistory),
      withLatestFrom(
        store.select(selectContainerManagerSubscriptionId),
        store.select(selectContainerManagerItemId),
        store.select(selectContainerManagerStatsHistoryRange),
      ),
      filter(([, subscriptionId, itemId]) => !!subscriptionId && !!itemId),
      switchMap(([{ containerId, adminMode }, subscriptionId, itemId, range]) =>
        service.getStatsHistory(subscriptionId!, itemId!, containerId, adminMode === true, range).pipe(
          map((response) => loadStatsHistorySuccess({ response })),
          catchError((error) => of(loadStatsHistoryFailure({ error: normalizeContainerManagerError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const loadContainerManagerLogs$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(ContainerManagerService)) =>
    actions$.pipe(
      ofType(loadLogs),
      withLatestFrom(store.select(selectContainerManagerSubscriptionId), store.select(selectContainerManagerItemId)),
      filter(([, subscriptionId, itemId]) => !!subscriptionId && !!itemId),
      switchMap(([{ containerId, adminMode, silent }, subscriptionId, itemId]) =>
        service.getLogs(subscriptionId!, itemId!, containerId, adminMode === true).pipe(
          map((response) => loadLogsSuccess({ response })),
          catchError((error) => of(loadLogsFailure({ error: normalizeContainerManagerError(error), silent }))),
        ),
      ),
    ),
  { functional: true },
);

export const pollContainerManagerLogs$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(loadLogsSuccess, selectResource),
      switchMap(() =>
        timer(LOG_POLL_INTERVAL_MS, LOG_POLL_INTERVAL_MS).pipe(
          withLatestFrom(
            store.select(selectContainerManagerSelectedContainerId),
            store.select(selectContainerManagerAdminMode),
          ),
          filter(([, containerId]) => !!containerId),
          map(([, containerId, adminMode]) => loadLogs({ containerId: containerId!, adminMode, silent: true })),
          takeUntil(actions$.pipe(ofType(clearContainerManager, enterContainerManager, selectResource))),
        ),
      ),
    ),
  { functional: true },
);

export const pollContainerManagerStatsHistory$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(loadStatsHistorySuccess, selectResource),
      switchMap(() =>
        timer(STATS_HISTORY_POLL_INTERVAL_MS, STATS_HISTORY_POLL_INTERVAL_MS).pipe(
          withLatestFrom(
            store.select(selectContainerManagerSelectedContainerId),
            store.select(selectContainerManagerAdminMode),
          ),
          filter(([, containerId]) => !!containerId),
          map(([, containerId, adminMode]) => loadStatsHistory({ containerId: containerId!, adminMode })),
          takeUntil(actions$.pipe(ofType(clearContainerManager, enterContainerManager, selectResource))),
        ),
      ),
    ),
  { functional: true },
);

export const runContainerManagerContainerAction$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(ContainerManagerService)) =>
    actions$.pipe(
      ofType(runContainerAction),
      withLatestFrom(
        store.select(selectContainerManagerSubscriptionId),
        store.select(selectContainerManagerItemId),
        store.select(selectContainerManagerAdminMode),
      ),
      filter(([, subscriptionId, itemId]) => !!subscriptionId && !!itemId),
      switchMap(([{ containerId, action }, subscriptionId, itemId, adminMode]) =>
        service.runContainerAction(subscriptionId!, itemId!, containerId, action, adminMode).pipe(
          map((response) => resourceActionSuccess({ response })),
          catchError((error) => of(resourceActionFailure({ error: normalizeContainerManagerError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const removeContainerManagerResource$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(ContainerManagerService)) =>
    actions$.pipe(
      ofType(removeResource),
      withLatestFrom(
        store.select(selectContainerManagerSubscriptionId),
        store.select(selectContainerManagerItemId),
        store.select(selectContainerManagerAdminMode),
      ),
      filter(([, subscriptionId, itemId]) => !!subscriptionId && !!itemId),
      switchMap(([{ resourceType, resourceId }, subscriptionId, itemId, adminMode]) =>
        service.removeResource(subscriptionId!, itemId!, resourceType, resourceId, adminMode).pipe(
          map((response) => resourceActionSuccess({ response })),
          catchError((error) => of(resourceActionFailure({ error: normalizeContainerManagerError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

/** After an action the listing (states, usage, links) is refreshed in place. */
export const reloadResourcesAfterAction$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(resourceActionSuccess),
      map(() => loadResources({ silent: true })),
    ),
  { functional: true },
);

/** Opening the editor for an existing project loads its compose file and `.env` from the host. */
export const loadComposeFilesOnOpen$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(ContainerManagerService)) =>
    actions$.pipe(
      ofType(openComposeEditor),
      filter(({ name }) => name !== null),
      withLatestFrom(
        store.select(selectContainerManagerSubscriptionId),
        store.select(selectContainerManagerItemId),
        store.select(selectContainerManagerAdminMode),
      ),
      switchMap(([{ name }, subscriptionId, itemId, adminMode]) =>
        service.getComposeFiles(subscriptionId!, itemId!, name!, adminMode).pipe(
          map((files) => loadComposeFilesSuccess({ files })),
          catchError((error) => of(loadComposeFilesFailure({ error: normalizeContainerManagerError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

/** Create, update, redeploy and remove of compose projects (results: `resourceActionSuccess` / `Failure`). */
export const runComposeAction$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(ContainerManagerService)) =>
    actions$.pipe(
      ofType(saveCompose, redeployCompose, removeCompose),
      withLatestFrom(
        store.select(selectContainerManagerSubscriptionId),
        store.select(selectContainerManagerItemId),
        store.select(selectContainerManagerAdminMode),
      ),
      filter(([, subscriptionId, itemId]) => !!subscriptionId && !!itemId),
      switchMap(([action, subscriptionId, itemId, adminMode]) => {
        const request =
          action.type === saveCompose.type
            ? action.create
              ? service.createCompose(subscriptionId!, itemId!, { ...action.input, name: action.name }, adminMode)
              : service.updateCompose(subscriptionId!, itemId!, action.name, action.input, adminMode)
            : action.type === redeployCompose.type
              ? service.redeployCompose(subscriptionId!, itemId!, action.name, action.options, adminMode)
              : service.removeCompose(subscriptionId!, itemId!, action.name, action.volumes, adminMode);

        return request.pipe(
          map((response) => resourceActionSuccess({ response })),
          catchError((error) => of(resourceActionFailure({ error: normalizeContainerManagerError(error) }))),
        );
      }),
    ),
  { functional: true },
);

export const installContainerManagerDocker$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(ContainerManagerService)) =>
    actions$.pipe(
      ofType(installDocker),
      withLatestFrom(
        store.select(selectContainerManagerSubscriptionId),
        store.select(selectContainerManagerItemId),
        store.select(selectContainerManagerAdminMode),
      ),
      filter(([, subscriptionId, itemId]) => !!subscriptionId && !!itemId),
      switchMap(([, subscriptionId, itemId, adminMode]) =>
        service.installDocker(subscriptionId!, itemId!, adminMode).pipe(
          map(() => installDockerStarted()),
          catchError((error) => of(installDockerFailure({ error: normalizeContainerManagerError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

/** While Docker is being installed, the listing is retried every 20 seconds until it succeeds. */
export const pollWhileDockerInstalls$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(installDockerStarted, loadResourcesFailure),
      filter((action) => action.type === installDockerStarted.type || action.dockerMissing?.installing === true),
      switchMap(() =>
        timer(DOCKER_INSTALL_POLL_MS).pipe(
          map(() => loadResources({ silent: true })),
          takeUntil(actions$.pipe(ofType(clearContainerManager, enterContainerManager, loadResourcesSuccess))),
        ),
      ),
    ),
  { functional: true },
);
