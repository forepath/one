import { createReducer, on } from '@ngrx/store';

import {
  type VehicleMutationKind,
  type VehicleRequest,
  type VehicleResourceKey,
  type VehicleResourceMap,
  clearVehicleMutation,
  clearVehicleResource,
  loadVehicleResource,
  loadVehicleResourceFailure,
  loadVehicleResourceSuccess,
  runVehicleMutation,
  runVehicleMutationFailure,
  runVehicleMutationSuccess,
  setVehicleViewTenant,
} from './vehicles.actions';

/** One resource slice: the last response of its request. */
export interface VehicleResource<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  loaded: boolean;
}

export type VehicleResources = { [K in VehicleResourceKey]?: VehicleResource<VehicleResourceMap[K]> };

export interface VehiclesState {
  /** `null` = own tenant; a tenant id or `all` (global views only). */
  viewTenantId: string | null;
  resources: VehicleResources;
  /** Last request per resource (re-run after mutations and tenant switches). */
  requests: { [K in VehicleResourceKey]?: VehicleRequest };
  mutating: boolean;
  mutationKind: VehicleMutationKind | null;
  mutationError: string | null;
  lastMutation: { kind: VehicleMutationKind; result: unknown } | null;
}

export const initialVehiclesState: VehiclesState = {
  viewTenantId: null,
  resources: {},
  requests: {},
  mutating: false,
  mutationKind: null,
  mutationError: null,
  lastMutation: null,
};

/** Single-record resources: a request for another record starts empty (no stale data of the previous one). */
const DETAIL_RESOURCES: readonly VehicleResourceKey[] = [
  'detail',
  'trip',
  'tripRevisions',
  'tripTrack',
  'accident',
  'attachments',
  'recentTrips',
  'licenceChecks',
];
const VEHICLE_FIGURES: readonly VehicleResourceKey[] = ['list', 'summary', 'detail'];
const TRIP_FIGURES: readonly VehicleResourceKey[] = [
  'trips',
  'recentTrips',
  'trip',
  'tripRevisions',
  'tripTrack',
  'summary',
  'detail',
  'list',
  'drivers',
];
const FUEL_FIGURES: readonly VehicleResourceKey[] = ['fuel', 'summary', 'detail'];
const MAINTENANCE_FIGURES: readonly VehicleResourceKey[] = [
  'maintenanceItems',
  'maintenanceRecords',
  'summary',
  'detail',
  'list',
];
const ACCIDENT_FIGURES: readonly VehicleResourceKey[] = ['accidents', 'accident', 'summary', 'detail', 'list'];
const ATTACHMENT_FIGURES: readonly VehicleResourceKey[] = ['attachments', 'accident', 'fuel', 'maintenanceRecords'];

/** Resources to re-request after a successful mutation (only those loaded before). */
export const VEHICLE_MUTATION_RELOADS: Record<VehicleMutationKind, readonly VehicleResourceKey[]> = {
  createVehicle: VEHICLE_FIGURES,
  updateVehicle: VEHICLE_FIGURES,
  deleteVehicle: VEHICLE_FIGURES,
  recordOdometer: [...VEHICLE_FIGURES, 'maintenanceItems'],
  createTrip: [...TRIP_FIGURES, 'maintenanceItems'],
  updateTrip: TRIP_FIGURES,
  voidTrip: TRIP_FIGURES,
  importGpx: TRIP_FIGURES,
  attachTrack: TRIP_FIGURES,
  createFuel: FUEL_FIGURES,
  updateFuel: FUEL_FIGURES,
  voidFuel: FUEL_FIGURES,
  createMaintenanceItem: MAINTENANCE_FIGURES,
  updateMaintenanceItem: MAINTENANCE_FIGURES,
  deleteMaintenanceItem: MAINTENANCE_FIGURES,
  completeMaintenanceItem: MAINTENANCE_FIGURES,
  createMaintenanceRecord: MAINTENANCE_FIGURES,
  deleteMaintenanceRecord: MAINTENANCE_FIGURES,
  createLicenceCheck: ['drivers', 'licenceChecks', 'summary'],
  deleteLicenceCheck: ['drivers', 'licenceChecks', 'summary'],
  createAccident: ACCIDENT_FIGURES,
  updateAccident: ACCIDENT_FIGURES,
  deleteAccident: ACCIDENT_FIGURES,
  uploadAttachment: ATTACHMENT_FIGURES,
  deleteAttachment: ATTACHMENT_FIGURES,
};

function emptyResource<T>(): VehicleResource<T> {
  return { data: null, loading: false, error: null, loaded: false };
}

function sameRequest(a: VehicleRequest | undefined, b: VehicleRequest): boolean {
  return a !== undefined && JSON.stringify(a) === JSON.stringify(b);
}

function patchResource(
  state: VehiclesState,
  key: VehicleResourceKey,
  patch: Partial<VehicleResource<unknown>>,
): VehicleResources {
  const current = (state.resources[key] as VehicleResource<unknown> | undefined) ?? emptyResource();

  return { ...state.resources, [key]: { ...current, ...patch } };
}

export const vehiclesReducer = createReducer(
  initialVehiclesState,
  on(loadVehicleResource, (state, { request, silent }) => {
    const key = request.key;
    const stale = DETAIL_RESOURCES.includes(key) && !sameRequest(state.requests[key], request);
    const patch: Partial<VehicleResource<unknown>> = silent ? {} : { loading: true, error: null };

    return {
      ...state,
      requests: { ...state.requests, [key]: request },
      resources: patchResource(state, key, stale ? { ...patch, data: null, loaded: false } : patch),
    };
  }),
  on(loadVehicleResourceSuccess, (state, { key, data }) => ({
    ...state,
    resources: patchResource(state, key, { data, loading: false, error: null, loaded: true }),
  })),
  on(loadVehicleResourceFailure, (state, { key, error }) => ({
    ...state,
    resources: patchResource(state, key, { loading: false, error, loaded: true }),
  })),
  on(clearVehicleResource, (state, { key }) => {
    const resources = { ...state.resources };
    const requests = { ...state.requests };

    delete resources[key];
    delete requests[key];

    return { ...state, resources, requests };
  }),
  on(setVehicleViewTenant, (state, { viewTenantId }) => ({
    ...state,
    viewTenantId: viewTenantId?.trim() || null,
  })),
  on(runVehicleMutation, (state, { mutation }) => ({
    ...state,
    mutating: true,
    mutationKind: mutation.kind,
    mutationError: null,
  })),
  on(runVehicleMutationSuccess, (state, { kind, result }) => ({
    ...state,
    mutating: false,
    mutationError: null,
    lastMutation: { kind, result },
  })),
  on(runVehicleMutationFailure, (state, { kind, error }) => ({
    ...state,
    mutating: false,
    mutationKind: kind,
    mutationError: error,
  })),
  on(clearVehicleMutation, (state) => ({
    ...state,
    mutationKind: null,
    mutationError: null,
    lastMutation: null,
  })),
);
