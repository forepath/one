import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { catchError, concatMap, filter, from, groupBy, map, mergeMap, of, switchMap, withLatestFrom } from 'rxjs';
import type { Observable } from 'rxjs';

import { AdminVehiclesService } from '../../services/admin-vehicles.service';

import {
  type VehicleMutation,
  type VehicleRequest,
  type VehicleResourceKey,
  loadVehicleResource,
  loadVehicleResourceFailure,
  loadVehicleResourceSuccess,
  reloadVehicleResources,
  runVehicleMutation,
  runVehicleMutationFailure,
  runVehicleMutationSuccess,
  setVehicleViewTenant,
} from './vehicles.actions';
import { VEHICLE_MUTATION_RELOADS } from './vehicles.reducer';
import { selectVehiclesState, selectVehicleViewTenantId } from './vehicles.selectors';

export function normalizeVehicleError(error: unknown): string {
  if (error && typeof error === 'object' && 'error' in error) {
    const body = (error as { error?: { message?: unknown } }).error;
    const message = body?.message;

    if (Array.isArray(message)) return message.join(', ');

    if (typeof message === 'string') return message;
  }

  if (error instanceof Error) return error.message;

  if (typeof error === 'string') return error;

  return 'An unexpected error occurred';
}

/** The API call of one read request (every resource follows the viewed tenant). */
export function vehicleRequest$(
  service: AdminVehiclesService,
  request: VehicleRequest,
  viewTenantId: string | null,
): Observable<unknown> {
  const tenant = viewTenantId ?? undefined;

  switch (request.key) {
    case 'list':
      return service.list(request.params, tenant);
    case 'summary':
      return service.summary(tenant);
    case 'statistics':
      return service.statistics(request.params, tenant);
    case 'detail':
      return service.get(request.id, tenant);
    case 'trips':
      return service.listTrips(request.params, tenant);
    case 'recentTrips':
      return service.listTrips({ vehicleId: request.vehicleId, limit: request.limit ?? 20, offset: 0 }, tenant);
    case 'trip':
      return service.getTrip(request.id, tenant);
    case 'tripRevisions':
      return service.tripRevisions(request.id, tenant);
    case 'tripTrack':
      return service.tripTrack(request.id, tenant);
    case 'fuel':
      return service.listFuel(request.params, tenant);
    case 'maintenanceItems':
      return service.listMaintenanceItems(request.params, tenant);
    case 'maintenanceRecords':
      return service.listMaintenanceRecords(request.params, tenant);
    case 'drivers':
      return service.listDrivers(request.params, tenant);
    case 'licenceChecks':
      return service.listLicenceChecks(request.params, tenant);
    case 'accidents':
      return service.listAccidents(request.params, tenant);
    case 'accident':
      return service.getAccident(request.id, tenant);
    case 'attachments':
      return service.listAttachments(request.ownerType, request.ownerId, tenant);
  }
}

/** The API call of one mutation (writes go to the viewed tenant). */
export function vehicleMutation$(
  service: AdminVehiclesService,
  mutation: VehicleMutation,
  viewTenantId: string | null,
): Observable<unknown> {
  const tenant = viewTenantId ?? undefined;

  switch (mutation.kind) {
    case 'createVehicle':
      return service.create(mutation.dto, tenant);
    case 'updateVehicle':
      return service.update(mutation.id, mutation.dto, tenant);
    case 'deleteVehicle':
      return service.delete(mutation.id, tenant);
    case 'recordOdometer':
      return service.recordOdometer(mutation.id, mutation.dto, tenant);
    case 'createTrip':
      return service.createTrip(mutation.dto, tenant);
    case 'updateTrip':
      return service.updateTrip(mutation.id, mutation.dto, tenant);
    case 'voidTrip':
      return service.voidTrip(mutation.id, mutation.reason, tenant);
    case 'importGpx':
      return service.importGpx(mutation.file, mutation.dto, tenant);
    case 'attachTrack':
      return service.attachTrack(mutation.id, mutation.file, tenant);
    case 'createFuel':
      return service.createFuel(mutation.dto, tenant);
    case 'updateFuel':
      return service.updateFuel(mutation.id, mutation.dto, tenant);
    case 'voidFuel':
      return service.voidFuel(mutation.id, mutation.reason, tenant);
    case 'createMaintenanceItem':
      return service.createMaintenanceItem(mutation.dto, tenant);
    case 'updateMaintenanceItem':
      return service.updateMaintenanceItem(mutation.id, mutation.dto, tenant);
    case 'deleteMaintenanceItem':
      return service.deleteMaintenanceItem(mutation.id, tenant);
    case 'completeMaintenanceItem':
      return service.completeMaintenanceItem(mutation.id, mutation.dto, tenant);
    case 'createMaintenanceRecord':
      return service.createMaintenanceRecord(mutation.dto, tenant);
    case 'deleteMaintenanceRecord':
      return service.deleteMaintenanceRecord(mutation.id, tenant);
    case 'createLicenceCheck':
      return service.createLicenceCheck(mutation.dto, tenant);
    case 'deleteLicenceCheck':
      return service.deleteLicenceCheck(mutation.id, tenant);
    case 'createAccident':
      return service.createAccident(mutation.dto, tenant);
    case 'updateAccident':
      return service.updateAccident(mutation.id, mutation.dto, tenant);
    case 'deleteAccident':
      return service.deleteAccident(mutation.id, tenant);
    case 'uploadAttachment':
      return service.uploadAttachment(mutation.ownerType, mutation.ownerId, mutation.file, mutation.caption, tenant);
    case 'deleteAttachment':
      return service.deleteAttachment(mutation.id, tenant);
  }
}

/** One stream per resource: a newer request of a resource cancels its older one. */
export const loadVehicleResource$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(AdminVehiclesService)) =>
    actions$.pipe(
      ofType(loadVehicleResource),
      withLatestFrom(store.select(selectVehicleViewTenantId)),
      groupBy(([{ request }]) => request.key),
      mergeMap((group$) =>
        group$.pipe(
          switchMap(([{ request }, viewTenantId]) =>
            vehicleRequest$(service, request, viewTenantId).pipe(
              map((data) => loadVehicleResourceSuccess({ key: request.key, data })),
              catchError((error) =>
                of(loadVehicleResourceFailure({ key: request.key, error: normalizeVehicleError(error) })),
              ),
            ),
          ),
        ),
      ),
    ),
  { functional: true },
);

export const runVehicleMutation$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(AdminVehiclesService)) =>
    actions$.pipe(
      ofType(runVehicleMutation),
      withLatestFrom(store.select(selectVehicleViewTenantId)),
      concatMap(([{ mutation }, viewTenantId]) =>
        vehicleMutation$(service, mutation, viewTenantId).pipe(
          mergeMap((result) =>
            from([
              runVehicleMutationSuccess({ kind: mutation.kind, result: result ?? null }),
              reloadVehicleResources({ keys: VEHICLE_MUTATION_RELOADS[mutation.kind] }),
            ]),
          ),
          catchError((error) =>
            of(runVehicleMutationFailure({ kind: mutation.kind, error: normalizeVehicleError(error) })),
          ),
        ),
      ),
    ),
  { functional: true },
);

/** Re-runs the last request of each given resource that was requested before (silently). */
export const reloadVehicleResources$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(reloadVehicleResources),
      withLatestFrom(store.select(selectVehiclesState)),
      mergeMap(([{ keys }, state]) =>
        from(
          keys
            .map((key) => state.requests[key])
            .filter((request): request is VehicleRequest => Boolean(request))
            .map((request) => loadVehicleResource({ request, silent: true })),
        ),
      ),
    ),
  { functional: true },
);

/** A tenant switch reloads every resource already on screen (with the loading state). */
export const reloadVehiclesOnTenantChange$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(setVehicleViewTenant),
      withLatestFrom(store.select(selectVehiclesState)),
      map(([, state]) =>
        (Object.keys(state.requests) as VehicleResourceKey[])
          .map((key) => state.requests[key])
          .filter((request): request is VehicleRequest => Boolean(request)),
      ),
      filter((requests) => requests.length > 0),
      mergeMap((requests) => from(requests.map((request) => loadVehicleResource({ request })))),
    ),
  { functional: true },
);
