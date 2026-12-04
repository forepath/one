import { createAction, props } from '@ngrx/store';

import type {
  Vehicle,
  VehicleAccident,
  VehicleAccidentInput,
  VehicleAccidentListParams,
  VehicleAttachment,
  VehicleAttachmentOwner,
  VehicleDriver,
  VehicleFuelEntry,
  VehicleFuelEntryInput,
  VehicleFuelEntryUpdate,
  VehicleFuelListParams,
  VehicleGpxImportInput,
  VehicleInput,
  VehicleLicenceCheck,
  VehicleLicenceCheckInput,
  VehicleListParams,
  VehicleMaintenanceItem,
  VehicleMaintenanceItemInput,
  VehicleDriverListParams,
  VehicleLicenceCheckListParams,
  VehicleMaintenanceListParams,
  VehicleMaintenanceRecordListParams,
  VehicleMaintenanceRecord,
  VehicleMaintenanceRecordInput,
  VehicleOdometerInput,
  VehiclePage,
  VehicleStatistics,
  VehicleStatisticsParams,
  VehicleSummary,
  VehicleTrack,
  VehicleTrip,
  VehicleTripInput,
  VehicleTripListParams,
  VehicleTripRevision,
} from '../../types/vehicles.types';

/** Data of every fleet resource (one slice each, keyed by the request kind). */
export interface VehicleResourceMap {
  list: VehiclePage<Vehicle>;
  summary: VehicleSummary;
  statistics: VehicleStatistics;
  detail: Vehicle;
  trips: VehiclePage<VehicleTrip>;
  /** Latest trips of one vehicle (map on the vehicle details). */
  recentTrips: VehiclePage<VehicleTrip>;
  trip: VehicleTrip;
  tripRevisions: VehicleTripRevision[];
  tripTrack: VehicleTrack;
  fuel: VehiclePage<VehicleFuelEntry>;
  maintenanceItems: VehiclePage<VehicleMaintenanceItem>;
  maintenanceRecords: VehiclePage<VehicleMaintenanceRecord>;
  drivers: VehiclePage<VehicleDriver>;
  licenceChecks: VehiclePage<VehicleLicenceCheck>;
  accidents: VehiclePage<VehicleAccident>;
  accident: VehicleAccident;
  attachments: VehicleAttachment[];
}

export type VehicleResourceKey = keyof VehicleResourceMap;

/** One read request; `key` names the resource slice it fills. */
export type VehicleRequest =
  | { key: 'list'; params: VehicleListParams }
  | { key: 'summary' }
  | { key: 'statistics'; params: VehicleStatisticsParams }
  | { key: 'detail'; id: string }
  | { key: 'trips'; params: VehicleTripListParams }
  | { key: 'recentTrips'; vehicleId: string; limit?: number }
  | { key: 'trip'; id: string }
  | { key: 'tripRevisions'; id: string }
  | { key: 'tripTrack'; id: string }
  | { key: 'fuel'; params: VehicleFuelListParams }
  | { key: 'maintenanceItems'; params: VehicleMaintenanceListParams }
  | { key: 'maintenanceRecords'; params: VehicleMaintenanceRecordListParams }
  | { key: 'drivers'; params: VehicleDriverListParams }
  | { key: 'licenceChecks'; params: VehicleLicenceCheckListParams }
  | { key: 'accidents'; params: VehicleAccidentListParams }
  | { key: 'accident'; id: string }
  | { key: 'attachments'; ownerType: VehicleAttachmentOwner; ownerId: string };

/** Writes; `kind` drives which resources reload afterwards. */
export type VehicleMutation =
  | { kind: 'createVehicle'; dto: VehicleInput }
  | { kind: 'updateVehicle'; id: string; dto: VehicleInput }
  | { kind: 'deleteVehicle'; id: string }
  | { kind: 'recordOdometer'; id: string; dto: VehicleOdometerInput }
  | { kind: 'createTrip'; dto: VehicleTripInput }
  | { kind: 'updateTrip'; id: string; dto: VehicleTripInput }
  | { kind: 'voidTrip'; id: string; reason: string }
  | { kind: 'importGpx'; file: File; dto: VehicleGpxImportInput }
  | { kind: 'attachTrack'; id: string; file: File }
  | { kind: 'createFuel'; dto: VehicleFuelEntryInput }
  | { kind: 'updateFuel'; id: string; dto: VehicleFuelEntryUpdate }
  | { kind: 'voidFuel'; id: string; reason: string }
  | { kind: 'createMaintenanceItem'; dto: VehicleMaintenanceItemInput }
  | { kind: 'updateMaintenanceItem'; id: string; dto: VehicleMaintenanceItemInput }
  | { kind: 'deleteMaintenanceItem'; id: string }
  | { kind: 'completeMaintenanceItem'; id: string; dto: VehicleMaintenanceRecordInput }
  | { kind: 'createMaintenanceRecord'; dto: VehicleMaintenanceRecordInput }
  | { kind: 'deleteMaintenanceRecord'; id: string }
  | { kind: 'createLicenceCheck'; dto: VehicleLicenceCheckInput }
  | { kind: 'deleteLicenceCheck'; id: string }
  | { kind: 'createAccident'; dto: VehicleAccidentInput }
  | { kind: 'updateAccident'; id: string; dto: VehicleAccidentInput }
  | { kind: 'deleteAccident'; id: string }
  | {
      kind: 'uploadAttachment';
      ownerType: VehicleAttachmentOwner;
      ownerId: string;
      file: File;
      caption?: string | null;
    }
  | { kind: 'deleteAttachment'; id: string };

export type VehicleMutationKind = VehicleMutation['kind'];

// ---- Reads ----

export const loadVehicleResource = createAction(
  '[Vehicles] Load Resource',
  props<{ request: VehicleRequest; silent?: boolean }>(),
);
export const loadVehicleResourceSuccess = createAction(
  '[Vehicles] Load Resource Success',
  props<{ key: VehicleResourceKey; data: unknown }>(),
);
export const loadVehicleResourceFailure = createAction(
  '[Vehicles] Load Resource Failure',
  props<{ key: VehicleResourceKey; error: string }>(),
);
export const clearVehicleResource = createAction('[Vehicles] Clear Resource', props<{ key: VehicleResourceKey }>());

/** Viewed tenant (`null` = own tenant, `all` = every tenant, read-only). */
export const setVehicleViewTenant = createAction(
  '[Vehicles] Set View Tenant',
  props<{ viewTenantId: string | null }>(),
);

/** Re-requests the last request of the given (loaded) resources. */
export const reloadVehicleResources = createAction(
  '[Vehicles] Reload Resources',
  props<{ keys: readonly VehicleResourceKey[] }>(),
);

// ---- Writes ----

export const runVehicleMutation = createAction('[Vehicles] Run Mutation', props<{ mutation: VehicleMutation }>());
export const runVehicleMutationSuccess = createAction(
  '[Vehicles] Run Mutation Success',
  props<{ kind: VehicleMutationKind; result: unknown }>(),
);
export const runVehicleMutationFailure = createAction(
  '[Vehicles] Run Mutation Failure',
  props<{ kind: VehicleMutationKind; error: string }>(),
);
export const clearVehicleMutation = createAction('[Vehicles] Clear Mutation');
