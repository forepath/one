import { GeocodeCacheEntity } from './geocode-cache.entity';
import { VehicleAccidentEntity } from './vehicle-accident.entity';
import { VehicleAttachmentEntity } from './vehicle-attachment.entity';
import { VehicleFuelEntryEntity } from './vehicle-fuel-entry.entity';
import { VehicleLicenceCheckEntity } from './vehicle-licence-check.entity';
import { VehicleMaintenanceItemEntity } from './vehicle-maintenance-item.entity';
import { VehicleMaintenanceRecordEntity } from './vehicle-maintenance-record.entity';
import { VehiclePositionEntity } from './vehicle-position.entity';
import { VehicleTripRevisionEntity } from './vehicle-trip-revision.entity';
import { VehicleTripEntity } from './vehicle-trip.entity';
import { VehicleEntity } from './vehicle.entity';

export * from './geocode-cache.entity';
export * from './vehicle-accident.entity';
export * from './vehicle-attachment.entity';
export * from './vehicle-fuel-entry.entity';
export * from './vehicle-licence-check.entity';
export * from './vehicle-maintenance-item.entity';
export * from './vehicle-maintenance-record.entity';
export * from './vehicle-position.entity';
export * from './vehicle-trip-revision.entity';
export * from './vehicle-trip.entity';
export * from './vehicle.entity';

/** Every fleet entity (TypeORM registration in the billing module and the app data source). */
export const VEHICLE_ENTITIES = [
  VehicleEntity,
  VehicleTripEntity,
  VehicleTripRevisionEntity,
  VehiclePositionEntity,
  VehicleFuelEntryEntity,
  VehicleMaintenanceItemEntity,
  VehicleMaintenanceRecordEntity,
  VehicleLicenceCheckEntity,
  VehicleAccidentEntity,
  VehicleAttachmentEntity,
  GeocodeCacheEntity,
] as const;
