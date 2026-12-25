import { HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import {
  catchError,
  defer,
  EMPTY,
  exhaustMap,
  filter,
  finalize,
  groupBy,
  map,
  mergeMap,
  of,
  switchMap,
  withLatestFrom,
} from 'rxjs';

import { ClientsService } from '../../services/clients.service';

import {
  addClientUser,
  addClientUserFailure,
  addClientUserSuccess,
  createClient,
  createClientFailure,
  createClientSuccess,
  deleteClient,
  deleteClientFailure,
  deleteClientSuccess,
  deleteProvisionedServer,
  deleteProvisionedServerFailure,
  deleteProvisionedServerSuccess,
  loadClient,
  loadClientFailure,
  loadClientUsers,
  loadClientUsersFailure,
  loadClientUsersSuccess,
  loadClients,
  loadClientsFailure,
  loadClientsRailPage,
  loadClientsRailPageFailure,
  loadClientsRailPageSuccess,
  loadClientsSuccess,
  pingClientFailure,
  pingClientSuccess,
  pingClients,
  loadClientSuccess,
  loadMoreClients,
  loadMoreClientsFailure,
  loadMoreClientsSuccess,
  loadProvisioningProviders,
  loadProvisioningProvidersFailure,
  loadProvisioningProvidersSuccess,
  loadServerInfo,
  loadServerInfoFailure,
  loadServerInfoSuccess,
  loadServerTypes,
  loadServerTypesFailure,
  loadServerTypesSuccess,
  loadLocations,
  loadLocationsFailure,
  loadLocationsSuccess,
  provisionServer,
  provisionServerFailure,
  provisionServerSuccess,
  refreshClientIsolation,
  refreshClientIsolationFailure,
  refreshClientIsolationSuccess,
  removeClientUser,
  removeClientUserFailure,
  removeClientUserSuccess,
  setActiveClient,
  resolveActiveClientSuccess,
  setActiveClientSuccess,
  updateClient,
  updateClientFailure,
  updateClientSuccess,
} from './clients.actions';
import {
  selectActiveClient,
  selectClientById,
  selectClientsRailPageQuery,
  selectClientsState,
} from './clients.selectors';
import type { ClientsRailPageQuery } from './clients.types';

/** Longest plain-text error body shown verbatim (longer bodies are proxy/error pages, not messages). */
const MAX_DISPLAYABLE_ERROR_TEXT_LENGTH = 500;

/** True for short plain-text error bodies; HTML pages (e.g. proxy 502/504 responses) are not shown verbatim. */
function isDisplayableErrorText(body: unknown): body is string {
  if (typeof body !== 'string') {
    return false;
  }

  const text = body.trim();

  return text.length > 0 && text.length <= MAX_DISPLAYABLE_ERROR_TEXT_LENGTH && !text.startsWith('<');
}

/**
 * Normalizes error messages from HTTP errors.
 */
function normalizeError(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    const body = error.error as { message?: unknown } | string | null | undefined;

    if (isDisplayableErrorText(body)) {
      return body.trim();
    }

    if (body && typeof body === 'object' && typeof body.message === 'string' && body.message.trim().length > 0) {
      return body.message;
    }

    return error.message || String(error.status);
  }

  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === 'string') {
    return error;
  }

  if (error && typeof error === 'object' && 'message' in error) {
    return String(error.message);
  }

  return 'An unexpected error occurred';
}

const BATCH_SIZE = 10;

export const loadClients$ = createEffect(
  (actions$ = inject(Actions), clientsService = inject(ClientsService)) => {
    return actions$.pipe(
      ofType(loadClients),
      switchMap(({ params }) => {
        const batchParams = {
          limit: params?.limit ?? BATCH_SIZE,
          offset: params?.offset ?? 0,
          search: params?.search?.trim() || undefined,
        };

        return clientsService.listClients(batchParams).pipe(
          map((clients) =>
            loadClientsSuccess({
              clients,
              hasMore: clients.length === BATCH_SIZE,
              nextOffset: clients.length,
            }),
          ),
          catchError((error) => of(loadClientsFailure({ error: normalizeError(error) }))),
        );
      }),
    );
  },
  { functional: true },
);

export const loadMoreClients$ = createEffect(
  (actions$ = inject(Actions), clientsService = inject(ClientsService), store = inject(Store)) => {
    return actions$.pipe(
      ofType(loadMoreClients),
      withLatestFrom(store.select(selectClientsState)),
      // Reducers run before effects: `appendLoading` is already true for an accepted request, so it must not
      // gate here (that dropped every request and left the loading state stuck). The reducer only accepts a
      // request when a batch can start; `exhaustMap` ignores requests while one is in flight.
      filter(([, state]) => state.hasMore && !state.loading),
      exhaustMap(([, state]) => {
        const batchParams = {
          limit: BATCH_SIZE,
          offset: state.nextOffset,
          search: state.search ?? undefined,
        };

        return clientsService.listClients(batchParams).pipe(
          map((clients) =>
            loadMoreClientsSuccess({
              clients,
              hasMore: clients.length === BATCH_SIZE,
              nextOffset: state.nextOffset + clients.length,
            }),
          ),
          catchError((error) => of(loadMoreClientsFailure({ error: normalizeError(error) }))),
        );
      }),
    );
  },
  { functional: true },
);

/**
 * Workspaces rail: requests exactly one page (plus one row to know whether a next page exists, the list endpoint
 * returns no total) and replaces the rail rows. The latest request wins.
 */
export const loadClientsRailPage$ = createEffect(
  (actions$ = inject(Actions), clientsService = inject(ClientsService)) => {
    return actions$.pipe(
      ofType(loadClientsRailPage),
      switchMap(({ query }) =>
        clientsService
          .listClients({ limit: query.limit + 1, offset: query.offset, search: query.search?.trim() || undefined })
          .pipe(
            map((clients) =>
              loadClientsRailPageSuccess({
                clients: clients.slice(0, query.limit),
                hasNext: clients.length > query.limit,
              }),
            ),
            catchError((error) => of(loadClientsRailPageFailure({ error: normalizeError(error) }))),
          ),
      ),
    );
  },
  { functional: true },
);

/** Reload the listed rail page (without a loading state) after workspaces were created or removed. */
export const reloadClientsRailPage$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) => {
    return actions$.pipe(
      ofType(createClientSuccess, deleteClientSuccess, provisionServerSuccess, deleteProvisionedServerSuccess),
      withLatestFrom(store.select(selectClientsRailPageQuery)),
      map(([, query]) => query),
      filter((query): query is ClientsRailPageQuery => query !== null),
      map((query) => loadClientsRailPage({ query, silent: true })),
    );
  },
  { functional: true },
);

/**
 * The active workspace must resolve even when it is neither in the loaded list nor on the current rail page (deep
 * link to a workspace on a later page): load it by id.
 */
export const resolveActiveClient$ = createEffect(
  (actions$ = inject(Actions), clientsService = inject(ClientsService), store = inject(Store)) => {
    return actions$.pipe(
      ofType(setActiveClientSuccess),
      withLatestFrom(store.select(selectActiveClient)),
      filter(([{ id }, activeClient]) => activeClient?.id !== id),
      switchMap(([{ id }]) =>
        clientsService.getClient(id).pipe(
          map((client) => resolveActiveClientSuccess({ client })),
          // Not resolvable (e.g. no access): the workspace simply stays unresolved, as before.
          catchError(() => EMPTY),
        ),
      ),
    );
  },
  { functional: true },
);

export const loadClient$ = createEffect(
  (actions$ = inject(Actions), clientsService = inject(ClientsService)) => {
    return actions$.pipe(
      ofType(loadClient),
      switchMap(({ id }) =>
        clientsService.getClient(id).pipe(
          map((client) => loadClientSuccess({ client })),
          catchError((error) => of(loadClientFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const createClient$ = createEffect(
  (actions$ = inject(Actions), clientsService = inject(ClientsService)) => {
    return actions$.pipe(
      ofType(createClient),
      exhaustMap(({ client }) =>
        clientsService.createClient(client).pipe(
          map((createdClient) => createClientSuccess({ client: createdClient })),
          catchError((error) => of(createClientFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const updateClient$ = createEffect(
  (actions$ = inject(Actions), clientsService = inject(ClientsService)) => {
    return actions$.pipe(
      ofType(updateClient),
      exhaustMap(({ id, client }) =>
        clientsService.updateClient(id, client).pipe(
          map((updatedClient) => updateClientSuccess({ client: updatedClient })),
          catchError((error) => of(updateClientFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const deleteClient$ = createEffect(
  (actions$ = inject(Actions), clientsService = inject(ClientsService)) => {
    return actions$.pipe(
      ofType(deleteClient),
      exhaustMap(({ id }) =>
        clientsService.deleteClient(id).pipe(
          map(() => deleteClientSuccess({ id })),
          catchError((error) => of(deleteClientFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const setActiveClient$ = createEffect(
  (actions$ = inject(Actions)) => {
    return actions$.pipe(
      ofType(setActiveClient),
      exhaustMap(({ id }) => {
        // For now, setActiveClient is a local state operation
        // If it requires an API call in the future, inject the service here
        return of(setActiveClientSuccess({ id }));
      }),
    );
  },
  { functional: true },
);

/** Concurrent workspace pings (each is a short health check proxied by the controller). */
const CLIENT_PING_CONCURRENCY = 4;

/**
 * Ping each listed workspace once per session so unreachable ones are flagged in the list without loading their
 * environments. Search / pagination reloads do not re-ping workspaces that were already checked.
 */
export const pingListedClients$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) => {
    return actions$.pipe(
      ofType(loadClientsSuccess, loadMoreClientsSuccess, loadClientsRailPageSuccess),
      withLatestFrom(store.select(selectClientsState)),
      map(([{ clients }, state]) => clients.map((c) => c.id).filter((id) => !(id in state.reachabilityErrors))),
      filter((clientIds) => clientIds.length > 0),
      map((clientIds) => pingClients({ clientIds })),
    );
  },
  { functional: true },
);

export const pingClients$ = createEffect(
  (actions$ = inject(Actions), clientsService = inject(ClientsService)) => {
    return actions$.pipe(
      ofType(pingClients),
      mergeMap(({ clientIds }) => clientIds),
      mergeMap(
        (clientId) =>
          clientsService.pingClient(clientId).pipe(
            map((result) => pingClientSuccess({ clientId, result })),
            catchError(() => of(pingClientFailure({ clientId }))),
          ),
        CLIENT_PING_CONCURRENCY,
      ),
    );
  },
  { functional: true },
);

// Container Isolation Effects
export const refreshClientIsolation$ = createEffect(
  (actions$ = inject(Actions), clientsService = inject(ClientsService)) => {
    return actions$.pipe(
      ofType(refreshClientIsolation),
      // Latest request wins per workspace: an older response must not overwrite a newer probe result.
      // A plain refresh never cancels an in-flight re-probe ("Re-check isolation") of the same workspace.
      groupBy(({ clientId }) => clientId),
      mergeMap((group$) => {
        let probeInFlight = false;

        return group$.pipe(
          filter(({ probe }) => !!probe || !probeInFlight),
          switchMap(({ clientId, probe }) =>
            defer(() => {
              probeInFlight = !!probe;

              return probe
                ? clientsService.probeClientIsolation(clientId)
                : clientsService.getClientIsolation(clientId);
            }).pipe(
              map((isolation) => refreshClientIsolationSuccess({ clientId, isolation })),
              catchError((error) => of(refreshClientIsolationFailure({ clientId, error: normalizeError(error) }))),
              finalize(() => {
                if (probe) {
                  probeInFlight = false;
                }
              }),
            ),
          ),
        );
      }),
    );
  },
  { functional: true },
);

// Provisioning Effects
export const loadProvisioningProviders$ = createEffect(
  (actions$ = inject(Actions), clientsService = inject(ClientsService)) => {
    return actions$.pipe(
      ofType(loadProvisioningProviders),
      exhaustMap(() =>
        clientsService.listProvisioningProviders().pipe(
          map((providers) => loadProvisioningProvidersSuccess({ providers })),
          catchError((error) => of(loadProvisioningProvidersFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const loadServerTypes$ = createEffect(
  (actions$ = inject(Actions), clientsService = inject(ClientsService)) => {
    return actions$.pipe(
      ofType(loadServerTypes),
      // The latest provider and location win.
      switchMap(({ providerType, location }) =>
        clientsService.getServerTypes(providerType, location).pipe(
          map((serverTypes) => loadServerTypesSuccess({ providerType, serverTypes })),
          catchError((error) => of(loadServerTypesFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const loadLocations$ = createEffect(
  (actions$ = inject(Actions), clientsService = inject(ClientsService)) => {
    return actions$.pipe(
      ofType(loadLocations),
      exhaustMap(({ providerType }) =>
        clientsService.getLocations(providerType).pipe(
          map((locations) => loadLocationsSuccess({ providerType, locations })),
          catchError((error) => of(loadLocationsFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const provisionServer$ = createEffect(
  (actions$ = inject(Actions), clientsService = inject(ClientsService)) => {
    return actions$.pipe(
      ofType(provisionServer),
      exhaustMap(({ dto }) =>
        clientsService.provisionServer(dto).pipe(
          map((server) => provisionServerSuccess({ server })),
          catchError((error) => of(provisionServerFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const loadServerInfo$ = createEffect(
  (actions$ = inject(Actions), clientsService = inject(ClientsService), store = inject(Store)) => {
    return actions$.pipe(
      ofType(loadServerInfo),
      mergeMap(({ clientId }) =>
        store.select(selectClientById(clientId)).pipe(
          switchMap((client) => {
            // Skip API call if client is not auto-provisioned to avoid 404s and protect rate limits
            if (!client?.isAutoProvisioned) {
              // Client is not auto-provisioned, skip the API call
              // Return a failure action with empty error to mark loading as complete without setting error state
              return of(loadServerInfoFailure({ clientId, error: '' }));
            }

            // Client is auto-provisioned, proceed with API call
            return clientsService.getServerInfo(clientId).pipe(
              map((serverInfo) => loadServerInfoSuccess({ clientId, serverInfo })),
              catchError((error) => {
                // Handle 404 gracefully - client doesn't have provisioning, this is expected
                if (error instanceof HttpErrorResponse && error.status === 404) {
                  // Silently ignore 404 - client doesn't have provisioning
                  // Don't set error state, just mark loading as complete
                  return of(loadServerInfoFailure({ clientId, error: '' }));
                }

                // For other errors, set the error message
                return of(loadServerInfoFailure({ clientId, error: normalizeError(error) }));
              }),
            );
          }),
        ),
      ),
    );
  },
  { functional: true },
);

// Automatically load server info after successful provisioning
export const loadServerInfoAfterProvisioning$ = createEffect(
  (actions$ = inject(Actions)) => {
    return actions$.pipe(
      ofType(provisionServerSuccess),
      map(({ server }) => {
        // Extract client ID from the server response
        // The server response is a ProvisionedServerResponseDto which extends ClientResponseDto
        return loadServerInfo({ clientId: server.id });
      }),
    );
  },
  { functional: true },
);

export const deleteProvisionedServer$ = createEffect(
  (actions$ = inject(Actions), clientsService = inject(ClientsService)) => {
    return actions$.pipe(
      ofType(deleteProvisionedServer),
      exhaustMap(({ clientId }) =>
        clientsService.deleteProvisionedServer(clientId).pipe(
          map(() => deleteProvisionedServerSuccess({ clientId })),
          catchError((error) => of(deleteProvisionedServerFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

// Client User Management Effects
export const loadClientUsers$ = createEffect(
  (actions$ = inject(Actions), clientsService = inject(ClientsService)) => {
    return actions$.pipe(
      ofType(loadClientUsers),
      exhaustMap(({ clientId }) =>
        clientsService.getClientUsers(clientId).pipe(
          map((users) => loadClientUsersSuccess({ clientId, users })),
          catchError((error) => of(loadClientUsersFailure({ clientId, error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const addClientUser$ = createEffect(
  (actions$ = inject(Actions), clientsService = inject(ClientsService)) => {
    return actions$.pipe(
      ofType(addClientUser),
      exhaustMap(({ clientId, dto }) =>
        clientsService.addClientUser(clientId, dto).pipe(
          map((user) => addClientUserSuccess({ clientId, user })),
          catchError((error) => of(addClientUserFailure({ clientId, error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const removeClientUser$ = createEffect(
  (actions$ = inject(Actions), clientsService = inject(ClientsService)) => {
    return actions$.pipe(
      ofType(removeClientUser),
      exhaustMap(({ clientId, relationshipId }) =>
        clientsService.removeClientUser(clientId, relationshipId).pipe(
          map(() => removeClientUserSuccess({ clientId, relationshipId })),
          catchError((error) =>
            of(removeClientUserFailure({ clientId, relationshipId, error: normalizeError(error) })),
          ),
        ),
      ),
    );
  },
  { functional: true },
);
