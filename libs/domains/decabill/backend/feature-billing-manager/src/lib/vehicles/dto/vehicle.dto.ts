import { IsKnownCurrency } from '@forepath/shared/backend/util-currency-input';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsIn,
  IsInt,
  IsISO8601,
  IsLatitude,
  IsLongitude,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import {
  VEHICLE_ACCIDENT_FAULTS,
  VEHICLE_ACCIDENT_STATUSES,
  VEHICLE_CATEGORIES,
  VEHICLE_ENERGY_TYPES,
  VEHICLE_ENERGY_UNITS,
  VEHICLE_FUEL_KINDS,
  VEHICLE_FUEL_PAYMENT_METHODS,
  VEHICLE_FUEL_TYPES,
  VEHICLE_LICENCE_CHECK_RESULTS,
  VEHICLE_MAINTENANCE_KINDS,
  VEHICLE_MAX_POSITIONS_PER_CALL,
  VEHICLE_OWNERSHIPS,
  VEHICLE_STATUSES,
  VEHICLE_TRIP_TYPES,
  VEHICLE_TYPES,
  VehicleLicenceCheckMethod,
} from '../constants/vehicle.constants';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const MAX_ODOMETER = 9_999_999;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** Optional nullable string field: `null` clears it. */
function NullableText(max: number) {
  return function (target: object, key: string) {
    IsOptional()(target, key);
    ValidateIf((_, v) => v !== null)(target, key);
    IsString()(target, key);
    MaxLength(max)(target, key);
    Transform(trim)(target, key);
  };
}

function NullableNumber(min: number, max: number, decimals = 2) {
  return function (target: object, key: string) {
    IsOptional()(target, key);
    ValidateIf((_, v) => v !== null)(target, key);
    Type(() => Number)(target, key);
    IsNumber({ maxDecimalPlaces: decimals })(target, key);
    Min(min)(target, key);
    Max(max)(target, key);
  };
}

function NullableInt(min: number, max: number) {
  return function (target: object, key: string) {
    IsOptional()(target, key);
    ValidateIf((_, v) => v !== null)(target, key);
    Type(() => Number)(target, key);
    IsInt()(target, key);
    Min(min)(target, key);
    Max(max)(target, key);
  };
}

function NullableDate() {
  return function (target: object, key: string) {
    IsOptional()(target, key);
    ValidateIf((_, v) => v !== null)(target, key);
    Matches(DATE_ONLY, { message: `${key} must be a date (YYYY-MM-DD)` })(target, key);
  };
}

function NullableUuid() {
  return function (target: object, key: string) {
    IsOptional()(target, key);
    ValidateIf((_, v) => v !== null)(target, key);
    IsUUID('4')(target, key);
  };
}

/** Write target tenant (TENANTS_ALLOW_GLOBAL_VIEWS); defaults to the request tenant. */
export class VehicleTenantBodyDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  viewTenantId?: string;
}

export class VehicleViewQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  viewTenantId?: string;
}

/** Paging and search of every fleet list (`limit` 1 to 500, default 50). */
export class VehiclePageQueryDto extends VehicleViewQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;
}

export class VehicleMaintenanceQueryDto extends VehiclePageQueryDto {
  @IsOptional()
  @IsUUID('4')
  vehicleId?: string;

  @IsOptional()
  @IsIn(['true', 'false'])
  dueOnly?: string;
}

export class VehicleLicenceCheckQueryDto extends VehiclePageQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  driverKey?: string;

  /** Only the entries of this driver (user id). */
  @IsOptional()
  @IsUUID('4')
  driverUserId?: string;
}

/** Drivers: `checkState` filters by the state of the latest licence check. */
export class VehicleDriverQueryDto extends VehiclePageQueryDto {
  @IsOptional()
  @IsIn(['ok', 'due', 'overdue', 'invalid', 'never_checked', 'attention'])
  checkState?: string;
}

export class VehicleListQueryDto extends VehiclePageQueryDto {
  @IsOptional()
  @IsIn(VEHICLE_STATUSES)
  status?: string;

  @IsOptional()
  @IsIn(VEHICLE_TYPES)
  type?: string;
}

// ── Vehicles ───────────────────────────────────────────────────────────────

/** Vehicle fields shared by create and update (all optional). */
export class VehicleFieldsDto extends VehicleTenantBodyDto {
  @NullableText(32)
  vin?: string | null;

  @IsOptional()
  @IsIn(VEHICLE_TYPES)
  type?: string;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsIn([...VEHICLE_CATEGORIES])
  category?: string | null;

  @NullableText(64)
  make?: string | null;

  @NullableText(64)
  model?: string | null;

  @NullableText(128)
  variant?: string | null;

  @NullableText(32)
  color?: string | null;

  @NullableInt(1900, 2100)
  modelYear?: number | null;

  @NullableDate()
  firstRegistrationOn?: string | null;

  @IsOptional()
  @IsIn(VEHICLE_FUEL_TYPES)
  fuelType?: string;

  @NullableNumber(0, 100_000)
  tankCapacityL?: number | null;

  @NullableNumber(0, 10_000)
  batteryCapacityKwh?: number | null;

  @NullableInt(0, 200)
  seats?: number | null;

  @NullableInt(0, 100_000)
  grossWeightKg?: number | null;

  @NullableInt(0, 2_000)
  co2GKm?: number | null;

  @NullableNumber(0, 99_999_999)
  listPriceGross?: number | null;

  @IsOptional()
  @IsKnownCurrency()
  currency?: string;

  @IsOptional()
  @IsIn(VEHICLE_OWNERSHIPS)
  ownership?: string;

  @NullableDate()
  acquiredOn?: string | null;

  @NullableDate()
  disposedOn?: string | null;

  @IsOptional()
  @IsIn(VEHICLE_STATUSES)
  status?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_ODOMETER)
  initialOdometerKm?: number;

  @NullableUuid()
  defaultDriverUserId?: string | null;

  @NullableText(255)
  defaultDriverName?: string | null;

  @NullableUuid()
  fixedAssetId?: string | null;

  @NullableUuid()
  inventoryWarehouseId?: string | null;

  @NullableText(255)
  insurer?: string | null;

  @NullableText(64)
  insurancePolicyNumber?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @Matches(/^[A-Za-z0-9._-]{1,16}$/, { message: 'expenseAccountNumber must be an account number' })
  expenseAccountNumber?: string | null;

  /** Default cost center of the vehicle (cost accounting assignment); `null` removes it. */
  @NullableUuid()
  costCenterId?: string | null;

  @NullableText(10_000)
  notes?: string | null;
}

export class CreateVehicleDto extends VehicleFieldsDto {
  @IsString()
  @Transform(trim)
  @Length(1, 20)
  licensePlate!: string;
}

export class UpdateVehicleDto extends VehicleFieldsDto {
  @IsOptional()
  @IsString()
  @Transform(trim)
  @Length(1, 20)
  licensePlate?: string;
}

/** Manual odometer reading (e.g. at a handover); only higher than the current reading. */
export class VehicleOdometerReadingDto extends VehicleTenantBodyDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_ODOMETER)
  odometerKm!: number;

  @IsOptional()
  @IsISO8601()
  readAt?: string;
}

// ── Trips (logbook) ────────────────────────────────────────────────────────

export class VehicleTripWaypointDto {
  @NullableText(512)
  address?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsLatitude()
  lat?: number | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsLongitude()
  lon?: number | null;
}

export class VehicleTripListQueryDto extends VehicleListQueryDto {
  @IsOptional()
  @IsUUID('4')
  vehicleId?: string;

  @IsOptional()
  @IsUUID('4')
  projectId?: string;

  @IsOptional()
  @IsIn(VEHICLE_TRIP_TYPES)
  tripType?: string;

  @IsOptional()
  /** `active` = complete and incomplete (everything except voided entries). */
  @IsIn(['complete', 'incomplete', 'voided', 'active'])
  tripStatus?: string;

  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;

  @IsOptional()
  @IsIn(['true', 'false'])
  unbilledOnly?: string;

  /** Only the entries of this driver (user id). */
  @IsOptional()
  @IsUUID('4')
  driverUserId?: string;
}

export class CreateVehicleTripDto extends VehicleTenantBodyDto {
  @IsUUID('4')
  vehicleId!: string;

  /** Optional for imported trips (they stay `incomplete` until classified). */
  @IsOptional()
  @IsIn(VEHICLE_TRIP_TYPES)
  tripType?: string;

  @IsISO8601()
  startedAt!: string;

  @IsISO8601()
  endedAt!: string;

  /** Defaults to the vehicle's current odometer reading. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_ODOMETER)
  startOdometerKm?: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_ODOMETER)
  endOdometerKm!: number;

  @NullableUuid()
  driverUserId?: string | null;

  @NullableText(255)
  driverName?: string | null;

  @NullableText(512)
  startAddress?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsLatitude()
  startLat?: number | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsLongitude()
  startLon?: number | null;

  @NullableText(512)
  endAddress?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsLatitude()
  endLat?: number | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsLongitude()
  endLon?: number | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsArray()
  @ArrayMaxSize(25)
  @ValidateNested({ each: true })
  @Type(() => VehicleTripWaypointDto)
  waypoints?: VehicleTripWaypointDto[] | null;

  @NullableText(4_000)
  route?: string | null;

  @NullableText(512)
  purpose?: string | null;

  @NullableText(255)
  businessPartner?: string | null;

  @NullableText(10_000)
  notes?: string | null;

  /** Business trips only: project the travel is billed on. */
  @NullableUuid()
  projectId?: string | null;

  @IsOptional()
  @IsBoolean()
  billable?: boolean;
}

export class UpdateVehicleTripDto extends VehicleTenantBodyDto {
  @IsOptional()
  @IsIn(VEHICLE_TRIP_TYPES)
  tripType?: string;

  @IsOptional()
  @IsISO8601()
  startedAt?: string;

  @IsOptional()
  @IsISO8601()
  endedAt?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_ODOMETER)
  startOdometerKm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_ODOMETER)
  endOdometerKm?: number;

  @NullableUuid()
  driverUserId?: string | null;

  @NullableText(255)
  driverName?: string | null;

  @NullableText(512)
  startAddress?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsLatitude()
  startLat?: number | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsLongitude()
  startLon?: number | null;

  @NullableText(512)
  endAddress?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsLatitude()
  endLat?: number | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsLongitude()
  endLon?: number | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsArray()
  @ArrayMaxSize(25)
  @ValidateNested({ each: true })
  @Type(() => VehicleTripWaypointDto)
  waypoints?: VehicleTripWaypointDto[] | null;

  @NullableText(4_000)
  route?: string | null;

  @NullableText(512)
  purpose?: string | null;

  @NullableText(255)
  businessPartner?: string | null;

  @NullableText(10_000)
  notes?: string | null;

  @NullableUuid()
  projectId?: string | null;

  @IsOptional()
  @IsBoolean()
  billable?: boolean;

  /** Mandatory after the edit window closed (documented correction). */
  @NullableText(512)
  reason?: string | null;
}

export class VoidVehicleTripDto extends VehicleTenantBodyDto {
  @IsString()
  @Transform(trim)
  @MinLength(3)
  @MaxLength(512)
  reason!: string;
}

export class ImportVehicleTripGpxDto extends VehicleTenantBodyDto {
  @IsUUID('4')
  vehicleId!: string;

  @IsOptional()
  @IsIn(VEHICLE_TRIP_TYPES)
  tripType?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_ODOMETER)
  startOdometerKm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_ODOMETER)
  endOdometerKm?: number;

  @NullableText(512)
  purpose?: string | null;

  @NullableText(255)
  businessPartner?: string | null;

  @NullableUuid()
  projectId?: string | null;

  @NullableUuid()
  driverUserId?: string | null;

  @NullableText(255)
  driverName?: string | null;
}

export class VehiclePositionInputDto {
  @IsISO8601()
  recordedAt!: string;

  @Type(() => Number)
  @IsLatitude()
  lat!: number;

  @Type(() => Number)
  @IsLongitude()
  lon!: number;

  @NullableNumber(0, 500, 1)
  speedKmh?: number | null;

  @NullableInt(0, 359)
  heading?: number | null;

  @NullableNumber(0, MAX_ODOMETER, 1)
  odometerKm?: number | null;
}

/** Telematics ingest: identify the vehicle by id, VIN or licence plate. */
export class VehicleTelematicsPositionsDto extends VehicleTenantBodyDto {
  @IsOptional()
  @IsUUID('4')
  vehicleId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  vin?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  licensePlate?: string;

  @IsArray()
  @ArrayMaxSize(VEHICLE_MAX_POSITIONS_PER_CALL)
  @ValidateNested({ each: true })
  @Type(() => VehiclePositionInputDto)
  positions!: VehiclePositionInputDto[];
}

// ── Fuel / charging ────────────────────────────────────────────────────────

export class VehicleFuelListQueryDto extends VehicleListQueryDto {
  @IsOptional()
  @IsUUID('4')
  vehicleId?: string;

  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;

  /** Only the entries of this driver (user id). */
  @IsOptional()
  @IsUUID('4')
  driverUserId?: string;
}

export class CreateVehicleFuelEntryDto extends VehicleTenantBodyDto {
  @IsUUID('4')
  vehicleId!: string;

  @IsOptional()
  @IsIn(VEHICLE_FUEL_KINDS)
  kind?: string;

  @IsIn(VEHICLE_ENERGY_TYPES)
  energyType!: string;

  @IsISO8601()
  fueledAt!: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Max(100_000)
  quantity!: number;

  @IsIn(VEHICLE_ENERGY_UNITS)
  unit!: string;

  @NullableInt(0, MAX_ODOMETER)
  odometerKm?: number | null;

  @IsOptional()
  @IsBoolean()
  fullTank?: boolean;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(1_000_000)
  amountGross!: number;

  /** Input VAT rate in percent (0 for receipts without deductible VAT). */
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(50)
  vatRate?: number;

  @IsOptional()
  @IsKnownCurrency()
  currency?: string;

  @IsOptional()
  @IsIn(VEHICLE_FUEL_PAYMENT_METHODS)
  paymentMethod?: string;

  @NullableText(255)
  station?: string | null;

  @NullableText(512)
  address?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsLatitude()
  lat?: number | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsLongitude()
  lon?: number | null;

  @NullableUuid()
  driverUserId?: string | null;

  @NullableText(255)
  driverName?: string | null;

  @NullableUuid()
  costCenterId?: string | null;

  /** Supplier invoice covering the entry (fuel card): the entry then books nothing itself. */
  @NullableUuid()
  supplierInvoiceId?: string | null;

  @NullableText(10_000)
  notes?: string | null;
}

/** Fuel entries are immutable bookings: only the notes and the covering supplier invoice can still be set. */
export class UpdateVehicleFuelEntryDto extends VehicleTenantBodyDto {
  @NullableText(10_000)
  notes?: string | null;

  /** Entries paid by supplier invoice (fuel card) only: link the statement once it arrives. */
  @NullableUuid()
  supplierInvoiceId?: string | null;
}

export class VoidVehicleEntryDto extends VehicleTenantBodyDto {
  @IsString()
  @Transform(trim)
  @MinLength(3)
  @MaxLength(512)
  reason!: string;
}

// ── Maintenance ────────────────────────────────────────────────────────────

export class CreateVehicleMaintenanceItemDto extends VehicleTenantBodyDto {
  @IsUUID('4')
  vehicleId!: string;

  @IsIn(VEHICLE_MAINTENANCE_KINDS)
  kind!: string;

  @IsString()
  @Transform(trim)
  @Length(1, 255)
  title!: string;

  @NullableInt(1, 240)
  intervalMonths?: number | null;

  @NullableInt(1, 1_000_000)
  intervalKm?: number | null;

  @NullableDate()
  nextDueOn?: string | null;

  @NullableInt(0, MAX_ODOMETER)
  nextDueKm?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(365)
  leadDays?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000)
  leadKm?: number;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @NullableText(10_000)
  notes?: string | null;
}

export class UpdateVehicleMaintenanceItemDto extends VehicleTenantBodyDto {
  @IsOptional()
  @IsIn(VEHICLE_MAINTENANCE_KINDS)
  kind?: string;

  @IsOptional()
  @IsString()
  @Transform(trim)
  @Length(1, 255)
  title?: string;

  @NullableInt(1, 240)
  intervalMonths?: number | null;

  @NullableInt(1, 1_000_000)
  intervalKm?: number | null;

  @NullableDate()
  nextDueOn?: string | null;

  @NullableInt(0, MAX_ODOMETER)
  nextDueKm?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(365)
  leadDays?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000)
  leadKm?: number;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @NullableText(10_000)
  notes?: string | null;
}

export class CreateVehicleMaintenanceRecordDto extends VehicleTenantBodyDto {
  @IsOptional()
  @IsUUID('4')
  vehicleId?: string;

  @IsOptional()
  @IsIn(VEHICLE_MAINTENANCE_KINDS)
  kind?: string;

  @IsOptional()
  @IsString()
  @Transform(trim)
  @Length(1, 255)
  title?: string;

  @Matches(DATE_ONLY, { message: 'performedOn must be a date (YYYY-MM-DD)' })
  performedOn!: string;

  @NullableInt(0, MAX_ODOMETER)
  odometerKm?: number | null;

  @NullableText(255)
  workshop?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsIn(['passed', 'minor_defects', 'major_defects', 'dangerous_defects', 'failed', 'done'])
  result?: string | null;

  @NullableNumber(0, 10_000_000)
  costNet?: number | null;

  @IsOptional()
  @IsKnownCurrency()
  currency?: string;

  @NullableUuid()
  supplierInvoiceId?: string | null;

  /** Next due date override (else the interval decides). */
  @NullableDate()
  nextDueOn?: string | null;

  @NullableText(10_000)
  notes?: string | null;
}

// ── Licence checks ─────────────────────────────────────────────────────────

export class CreateVehicleLicenceCheckDto extends VehicleTenantBodyDto {
  @NullableUuid()
  driverUserId?: string | null;

  /** Required without a user account. */
  @NullableText(255)
  driverName?: string | null;

  @NullableText(64)
  licenceNumber?: string | null;

  @NullableText(64)
  licenceClasses?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @Matches(/^[A-Z]{2}$/)
  issuingCountry?: string | null;

  @NullableDate()
  licenceExpiresOn?: string | null;

  @Matches(DATE_ONLY, { message: 'checkedOn must be a date (YYYY-MM-DD)' })
  checkedOn!: string;

  @IsOptional()
  @IsIn(Object.values(VehicleLicenceCheckMethod))
  method?: string;

  @IsOptional()
  @IsIn(VEHICLE_LICENCE_CHECK_RESULTS)
  result?: string;

  /** Defaults to `checkedOn` + `BILLING_VEHICLE_LICENCE_CHECK_INTERVAL_MONTHS`. */
  @NullableDate()
  nextCheckDue?: string | null;

  @NullableText(10_000)
  notes?: string | null;
}

// ── Accidents ──────────────────────────────────────────────────────────────

export class VehicleAccidentPartyDto {
  @NullableText(255)
  name?: string | null;

  @NullableText(512)
  address?: string | null;

  @NullableText(64)
  phone?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== '')
  @IsEmail()
  @MaxLength(255)
  email?: string | null;

  @NullableText(20)
  licensePlate?: string | null;

  @NullableText(128)
  vehicle?: string | null;

  @NullableText(255)
  insurer?: string | null;

  @NullableText(64)
  policyNumber?: string | null;

  @NullableText(64)
  greenCardNumber?: string | null;

  @NullableText(2_000)
  damage?: string | null;
}

export class VehicleAccidentWitnessDto {
  @NullableText(255)
  name?: string | null;

  @NullableText(512)
  address?: string | null;

  @NullableText(64)
  phone?: string | null;
}

export class VehicleAccidentListQueryDto extends VehicleListQueryDto {
  @IsOptional()
  @IsUUID('4')
  vehicleId?: string;

  @IsOptional()
  @IsIn(VEHICLE_ACCIDENT_STATUSES)
  accidentStatus?: string;

  @IsOptional()
  @IsIn(['true', 'false'])
  openOnly?: string;

  /** Only the entries of this driver (user id). */
  @IsOptional()
  @IsUUID('4')
  driverUserId?: string;
}

/** Accident fields shared by create and update (all optional). */
export class VehicleAccidentFieldsDto extends VehicleTenantBodyDto {
  @NullableText(512)
  address?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsLatitude()
  lat?: number | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsLongitude()
  lon?: number | null;

  @NullableUuid()
  driverUserId?: string | null;

  @NullableText(255)
  driverName?: string | null;

  @NullableUuid()
  tripId?: string | null;

  @IsOptional()
  @IsIn(VEHICLE_ACCIDENT_STATUSES)
  status?: string;

  @IsOptional()
  @IsIn(VEHICLE_ACCIDENT_FAULTS)
  fault?: string;

  @NullableText(10_000)
  circumstances?: string | null;

  @NullableText(255)
  conditions?: string | null;

  @NullableInt(0, MAX_ODOMETER)
  odometerKm?: number | null;

  @IsOptional()
  @IsBoolean()
  injuries?: boolean;

  @NullableText(10_000)
  injuriesDescription?: string | null;

  @IsOptional()
  @IsBoolean()
  policeInvolved?: boolean;

  @NullableText(64)
  policeReportNumber?: string | null;

  @NullableText(255)
  policeStation?: string | null;

  @IsOptional()
  @IsBoolean()
  vehicleDrivable?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => VehicleAccidentPartyDto)
  otherParties?: VehicleAccidentPartyDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => VehicleAccidentWitnessDto)
  witnesses?: VehicleAccidentWitnessDto[];

  @NullableText(10_000)
  damageDescription?: string | null;

  @NullableNumber(0, 99_999_999)
  estimatedDamage?: number | null;

  @NullableNumber(0, 99_999_999)
  repairCost?: number | null;

  @NullableNumber(0, 99_999_999)
  insuranceReimbursement?: number | null;

  @NullableNumber(0, 99_999_999)
  deductible?: number | null;

  @IsOptional()
  @IsKnownCurrency()
  currency?: string;

  @NullableText(255)
  insurer?: string | null;

  @NullableText(64)
  insuranceClaimNumber?: string | null;

  @NullableText(10_000)
  notes?: string | null;
}

export class CreateVehicleAccidentDto extends VehicleAccidentFieldsDto {
  @IsUUID('4')
  vehicleId!: string;

  @IsISO8601()
  occurredAt!: string;

  @IsString()
  @Transform(trim)
  @Length(1, 10_000)
  description!: string;
}

export class UpdateVehicleAccidentDto extends VehicleAccidentFieldsDto {
  @IsOptional()
  @IsUUID('4')
  vehicleId?: string;

  @IsOptional()
  @IsISO8601()
  occurredAt?: string;

  @IsOptional()
  @IsString()
  @Transform(trim)
  @Length(1, 10_000)
  description?: string;
}

export class VehicleAttachmentUploadDto extends VehicleTenantBodyDto {
  @NullableText(255)
  caption?: string | null;
}

// ── Statistics / reports ───────────────────────────────────────────────────

export class VehicleStatisticsQueryDto extends VehicleViewQueryDto {
  @IsOptional()
  @IsUUID('4')
  vehicleId?: string;

  @IsDateString()
  from!: string;

  @IsDateString()
  to!: string;
}

export class VehicleLogbookRequestDto extends VehicleViewQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  year!: number;
}

export class GeocodeSearchQueryDto {
  @IsString()
  @Transform(trim)
  @Length(3, 300)
  q!: string;

  @IsOptional()
  @IsString()
  @Matches(/^[a-z]{2}(-[A-Z]{2})?$/)
  lang?: string;
}

export class GeocodeReverseQueryDto {
  @Type(() => Number)
  @IsLatitude()
  lat!: number;

  @Type(() => Number)
  @IsLongitude()
  lon!: number;

  @IsOptional()
  @IsString()
  @Matches(/^[a-z]{2}(-[A-Z]{2})?$/)
  lang?: string;
}

// ── Responses ──────────────────────────────────────────────────────────────

export interface VehicleResponseDto {
  id: string;
  tenantId: string;
  vehicleNumber: string;
  licensePlate: string;
  vin: string | null;
  vinCheckDigitValid: boolean | null;
  type: string;
  category: string | null;
  make: string | null;
  model: string | null;
  variant: string | null;
  color: string | null;
  modelYear: number | null;
  firstRegistrationOn: string | null;
  fuelType: string;
  tankCapacityL: number | null;
  batteryCapacityKwh: number | null;
  seats: number | null;
  grossWeightKg: number | null;
  co2GKm: number | null;
  listPriceGross: number | null;
  currency: string;
  ownership: string;
  acquiredOn: string | null;
  disposedOn: string | null;
  status: string;
  initialOdometerKm: number;
  odometerKm: number;
  odometerReadAt: Date | null;
  defaultDriverUserId: string | null;
  defaultDriverName: string | null;
  fixedAssetId: string | null;
  fixedAssetNumber: string | null;
  inventoryWarehouseId: string | null;
  inventoryWarehouseCode: string | null;
  insurer: string | null;
  insurancePolicyNumber: string | null;
  expenseAccountNumber: string | null;
  costCenterId: string | null;
  costCenterNumber: string | null;
  notes: string | null;
  /** Maintenance items due within their lead time or overdue. */
  dueMaintenanceCount: number;
  overdueMaintenanceCount: number;
  openAccidentCount: number;
  incompleteTripCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface VehicleTripResponseDto {
  id: string;
  tenantId: string;
  vehicleId: string;
  vehicleNumber: string | null;
  licensePlate: string | null;
  sequence: number;
  tripType: string;
  status: string;
  source: string;
  driverUserId: string | null;
  driverName: string | null;
  startedAt: Date;
  endedAt: Date;
  durationMinutes: number;
  startOdometerKm: number;
  endOdometerKm: number;
  distanceKm: number;
  startAddress: string | null;
  startLat: number | null;
  startLon: number | null;
  endAddress: string | null;
  endLat: number | null;
  endLon: number | null;
  waypoints: Array<{ address?: string | null; lat?: number | null; lon?: number | null }>;
  route: string | null;
  purpose: string | null;
  businessPartner: string | null;
  notes: string | null;
  projectId: string | null;
  projectName: string | null;
  billable: boolean;
  invoiceId: string | null;
  invoiceNumber: string | null;
  billedAt: Date | null;
  billedAmountNet: number | null;
  trackDistanceKm: number | null;
  trackPointCount: number;
  revision: number;
  editableUntil: Date;
  locked: boolean;
  voidedAt: Date | null;
  voidReason: string | null;
  /** Missing mandatory logbook fields (`incomplete` trips). */
  missingFields: string[];
  /** Odometer gap to the previous trip of the vehicle (km; `0` = seamless, `null` = first trip). */
  odometerGapKm: number | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Customer view of a business trip on their project (no driver, no GPS track). */
export interface ProjectTripResponseDto {
  id: string;
  startedAt: Date;
  endedAt: Date;
  durationMinutes: number;
  distanceKm: number;
  startAddress: string | null;
  endAddress: string | null;
  purpose: string | null;
  licensePlate: string | null;
  billedAt: Date | null;
  invoiceId: string | null;
}

export interface VehicleTripRevisionResponseDto {
  id: string;
  revision: number;
  changedFields: string[];
  reason: string | null;
  afterLock: boolean;
  changedByUserId: string | null;
  changedAt: Date;
  snapshot: Record<string, unknown>;
}

export interface VehicleTrackResponseDto {
  tripId: string;
  points: Array<{ lat: number; lon: number; recordedAt: Date; speedKmh: number | null }>;
  /** Points were thinned out for display. */
  simplified: boolean;
  totalPoints: number;
  distanceKm: number | null;
}

export interface VehicleFuelEntryResponseDto {
  id: string;
  tenantId: string;
  vehicleId: string;
  licensePlate: string | null;
  entryNumber: string;
  kind: string;
  energyType: string;
  fueledAt: Date;
  quantity: number;
  unit: string;
  odometerKm: number | null;
  fullTank: boolean;
  amountGross: number;
  vatRate: number;
  amountNet: number;
  vatAmount: number;
  currency: string;
  paymentMethod: string;
  station: string | null;
  address: string | null;
  lat: number | null;
  lon: number | null;
  driverUserId: string | null;
  driverName: string | null;
  costCenterId: string | null;
  supplierInvoiceId: string | null;
  supplierInvoiceNumber: string | null;
  /** The entry books its own expense (not covered by a supplier invoice, not voided). */
  booksExpense: boolean;
  /** Consumption since the previous full refuel (l or kWh per 100 km), when computable. */
  consumptionPer100Km: number | null;
  notes: string | null;
  voidedAt: Date | null;
  voidReason: string | null;
  attachmentCount: number;
  createdAt: Date;
}

export interface VehicleMaintenanceItemResponseDto {
  id: string;
  tenantId: string;
  vehicleId: string;
  licensePlate: string | null;
  kind: string;
  title: string;
  intervalMonths: number | null;
  intervalKm: number | null;
  nextDueOn: string | null;
  nextDueKm: number | null;
  leadDays: number;
  leadKm: number;
  lastDoneOn: string | null;
  lastDoneKm: number | null;
  active: boolean;
  /** `ok`, `due` (within lead time) or `overdue`. */
  dueState: 'ok' | 'due' | 'overdue';
  remainingDays: number | null;
  remainingKm: number | null;
  notes: string | null;
}

export interface VehicleMaintenanceRecordResponseDto {
  id: string;
  tenantId: string;
  vehicleId: string;
  licensePlate: string | null;
  itemId: string | null;
  kind: string;
  title: string;
  performedOn: string;
  odometerKm: number | null;
  workshop: string | null;
  result: string | null;
  costNet: number | null;
  currency: string;
  supplierInvoiceId: string | null;
  supplierInvoiceNumber: string | null;
  notes: string | null;
  attachmentCount: number;
  createdAt: Date;
}

export interface VehicleLicenceCheckResponseDto {
  id: string;
  tenantId: string;
  driverUserId: string | null;
  driverName: string;
  driverKey: string;
  licenceNumber: string | null;
  licenceClasses: string | null;
  issuingCountry: string | null;
  licenceExpiresOn: string | null;
  checkedOn: string;
  method: string;
  result: string;
  nextCheckDue: string;
  checkedByUserId: string | null;
  notes: string | null;
  createdAt: Date;
}

export interface VehicleDriverResponseDto {
  tenantId: string;
  driverKey: string;
  driverUserId: string | null;
  driverName: string;
  lastCheckedOn: string | null;
  lastResult: string | null;
  nextCheckDue: string | null;
  licenceExpiresOn: string | null;
  licenceClasses: string | null;
  /** `ok`, `due`, `overdue`, `invalid` or `never_checked`. */
  checkState: 'ok' | 'due' | 'overdue' | 'invalid' | 'never_checked';
  tripCount: number;
}

export interface VehicleAttachmentResponseDto {
  id: string;
  ownerType: string;
  ownerId: string;
  fileName: string;
  contentType: string;
  byteSize: number;
  caption: string | null;
  isImage: boolean;
  createdAt: Date;
}

export interface VehicleAccidentResponseDto {
  id: string;
  tenantId: string;
  vehicleId: string;
  licensePlate: string | null;
  accidentNumber: string;
  occurredAt: Date;
  address: string | null;
  lat: number | null;
  lon: number | null;
  driverUserId: string | null;
  driverName: string | null;
  tripId: string | null;
  tripSequence: number | null;
  status: string;
  fault: string;
  description: string;
  circumstances: string | null;
  conditions: string | null;
  odometerKm: number | null;
  injuries: boolean;
  injuriesDescription: string | null;
  policeInvolved: boolean;
  policeReportNumber: string | null;
  policeStation: string | null;
  vehicleDrivable: boolean;
  otherParties: VehicleAccidentPartyDto[];
  witnesses: VehicleAccidentWitnessDto[];
  damageDescription: string | null;
  estimatedDamage: number | null;
  repairCost: number | null;
  insuranceReimbursement: number | null;
  deductible: number | null;
  /** Repair cost − insurance reimbursement (own cost of the accident). */
  netCost: number | null;
  currency: string;
  insurer: string | null;
  insuranceClaimNumber: string | null;
  closedAt: Date | null;
  notes: string | null;
  attachments: VehicleAttachmentResponseDto[];
  createdAt: Date;
  updatedAt: Date;
}

export interface PaginatedVehicleResponseDto<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface VehicleSummaryResponseDto {
  vehicles: number;
  active: number;
  inWorkshop: number;
  maintenanceDue: number;
  maintenanceOverdue: number;
  openAccidents: number;
  incompleteTrips: number;
  driversCheckDue: number;
  /** Kilometres driven in the current month. */
  kmThisMonth: number;
  unbilledTravelTrips: number;
}

export interface VehicleStatisticsResponseDto {
  from: string;
  to: string;
  currency: string;
  kpis: {
    distanceKm: number;
    businessKm: number;
    privateKm: number;
    commuteKm: number;
    /** Private share of the distance (percent) — basis of the private use under the logbook method. */
    privateSharePercent: number | null;
    trips: number;
    drivingMinutes: number;
    fuelCostNet: number;
    supplierCostNet: number;
    totalCostNet: number;
    costPerKm: number | null;
    energyQuantity: Record<string, number>;
    averageConsumption: Record<string, number | null>;
    billedTravelNet: number;
    accidents: number;
    accidentNetCost: number;
    /**
     * Driving time of business trips at the drivers' internal hourly cost rates (calculated, never booked; not part
     * of `totalCostNet`). Admins only: null for managers and tokens without `employee_profile:admin`.
     */
    driverTimeCostNet: number | null;
    /** Business driving minutes without a driver rate (no employee profile / rate); null like `driverTimeCostNet`. */
    driverTimeUnvaluedMinutes: number | null;
  };
  series: Array<{
    month: string;
    distanceKm: number;
    businessKm: number;
    privateKm: number;
    costNet: number;
    /** Driver time at internal cost of the month; null without access to internal costs. */
    driverTimeCostNet: number | null;
  }>;
  byVehicle: Array<{
    vehicleId: string;
    licensePlate: string;
    tenantId: string;
    distanceKm: number;
    privateSharePercent: number | null;
    costNet: number;
    costPerKm: number | null;
  }>;
  byTripType: Array<{ tripType: string; distanceKm: number; trips: number }>;
  byTenant?: Array<{ tenantId: string; distanceKm: number; costNet: number; vehicles: number }>;
  /** Amounts left out of the totals because no exchange rate was available (per currency). */
  unconverted: Array<{ currency: string; amount: number }>;
}

export interface GeocodeResultDto {
  label: string;
  lat: number;
  lon: number;
  type: string | null;
}

export interface VehicleMapConfigResponseDto {
  tileUrl: string;
  attribution: string;
  maxZoom: number;
  geocodingEnabled: boolean;
}
