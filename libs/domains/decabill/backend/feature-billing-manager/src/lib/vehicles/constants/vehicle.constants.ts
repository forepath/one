/**
 * Fleet management: vehicles, logbook (Fahrtenbuch), fuel / charging, maintenance, licence checks and accidents.
 * Vehicles are internal master data of a tenant; only business trips of a project are visible to its customer.
 */

/** Vehicle body type (registration document / common fleet classes). */
export enum VehicleType {
  CAR = 'car',
  VAN = 'van',
  LORRY = 'lorry',
  TRACTOR_UNIT = 'tractor_unit',
  BUS = 'bus',
  MOTORCYCLE = 'motorcycle',
  TRAILER = 'trailer',
  AGRICULTURAL = 'agricultural',
  SPECIAL = 'special',
  OTHER = 'other',
}

export const VEHICLE_TYPES = Object.values(VehicleType);

/** EU vehicle categories (Regulation (EU) 2018/858, 168/2013, 167/2013). */
export const VEHICLE_CATEGORIES = [
  'M1',
  'M2',
  'M3',
  'N1',
  'N2',
  'N3',
  'O1',
  'O2',
  'O3',
  'O4',
  'L1e',
  'L2e',
  'L3e',
  'L4e',
  'L5e',
  'L6e',
  'L7e',
  'T',
  'C',
  'R',
  'S',
] as const;

export enum VehicleFuelType {
  PETROL = 'petrol',
  DIESEL = 'diesel',
  ELECTRIC = 'electric',
  HYBRID_PETROL = 'hybrid_petrol',
  HYBRID_DIESEL = 'hybrid_diesel',
  PLUG_IN_HYBRID = 'plug_in_hybrid',
  LPG = 'lpg',
  CNG = 'cng',
  LNG = 'lng',
  HYDROGEN = 'hydrogen',
  NONE = 'none',
  OTHER = 'other',
}

export const VEHICLE_FUEL_TYPES = Object.values(VehicleFuelType);

export enum VehicleOwnership {
  OWNED = 'owned',
  LEASED = 'leased',
  FINANCED = 'financed',
  RENTED = 'rented',
  /** Private vehicle of an employee / the owner used for business (mileage allowance). */
  PRIVATE = 'private',
}

export const VEHICLE_OWNERSHIPS = Object.values(VehicleOwnership);

export enum VehicleStatus {
  ACTIVE = 'active',
  WORKSHOP = 'workshop',
  INACTIVE = 'inactive',
  DISPOSED = 'disposed',
}

export const VEHICLE_STATUSES = Object.values(VehicleStatus);

/** Logbook trip classification (German tax logbook: business, private, home ↔ first place of work). */
export enum VehicleTripType {
  BUSINESS = 'business',
  PRIVATE = 'private',
  COMMUTE = 'commute',
}

export const VEHICLE_TRIP_TYPES = Object.values(VehicleTripType);

export enum VehicleTripStatus {
  /** All mandatory logbook fields are present. */
  COMPLETE = 'complete',
  /** Imported (GPX / telematics) and not classified yet: missing purpose / partner / type. */
  INCOMPLETE = 'incomplete',
  /** Cancelled entry; stays in the logbook with its reason (sequence without gaps). */
  VOIDED = 'voided',
}

export const VEHICLE_TRIP_STATUSES = Object.values(VehicleTripStatus);

export enum VehicleTripSource {
  MANUAL = 'manual',
  GPX = 'gpx',
  TELEMATICS = 'telematics',
}

export const VEHICLE_TRIP_SOURCES = Object.values(VehicleTripSource);

export enum VehicleFuelKind {
  FUEL = 'fuel',
  CHARGING = 'charging',
}

export const VEHICLE_FUEL_KINDS = Object.values(VehicleFuelKind);

export enum VehicleEnergyType {
  PETROL = 'petrol',
  DIESEL = 'diesel',
  ELECTRICITY = 'electricity',
  LPG = 'lpg',
  CNG = 'cng',
  LNG = 'lng',
  HYDROGEN = 'hydrogen',
  ADBLUE = 'adblue',
  OTHER = 'other',
}

export const VEHICLE_ENERGY_TYPES = Object.values(VehicleEnergyType);

export enum VehicleEnergyUnit {
  LITRE = 'l',
  KWH = 'kwh',
  KG = 'kg',
}

export const VEHICLE_ENERGY_UNITS = Object.values(VehicleEnergyUnit);

/** How a fuel / charging entry was paid; decides whether (and against which account) it books an expense. */
export enum VehicleFuelPaymentMethod {
  /** Paid from the company cash box. */
  CASH = 'cash',
  /** Company bank account / company card debited from the bank account. */
  BANK = 'bank',
  /** Paid privately by the owner (owner contribution). */
  OWNER = 'owner',
  /** Billed later by a supplier (fuel card statement): the supplier invoice books the cost, the entry does not. */
  SUPPLIER_INVOICE = 'supplier_invoice',
}

export const VEHICLE_FUEL_PAYMENT_METHODS = Object.values(VehicleFuelPaymentMethod);

export enum VehicleMaintenanceKind {
  /** Hauptuntersuchung (periodic technical inspection, Directive 2014/45/EU). */
  GENERAL_INSPECTION = 'general_inspection',
  EMISSIONS_TEST = 'emissions_test',
  /** Sicherheitsprüfung (lorries, buses, trailers). */
  SAFETY_INSPECTION = 'safety_inspection',
  SERVICE = 'service',
  OIL_CHANGE = 'oil_change',
  TYRES = 'tyres',
  BRAKES = 'brakes',
  TACHOGRAPH = 'tachograph',
  /** Annual inspection under accident prevention regulations (DGUV Vorschrift 70 / UVV). */
  ACCIDENT_PREVENTION = 'accident_prevention',
  FIRST_AID_KIT = 'first_aid_kit',
  OTHER = 'other',
}

export const VEHICLE_MAINTENANCE_KINDS = Object.values(VehicleMaintenanceKind);

export enum VehicleLicenceCheckMethod {
  VISUAL = 'visual',
  ELECTRONIC = 'electronic',
}

export enum VehicleLicenceCheckResult {
  VALID = 'valid',
  INVALID = 'invalid',
  EXPIRED = 'expired',
  SUSPENDED = 'suspended',
}

export const VEHICLE_LICENCE_CHECK_RESULTS = Object.values(VehicleLicenceCheckResult);

export enum VehicleAccidentStatus {
  REPORTED = 'reported',
  CLAIM_FILED = 'claim_filed',
  IN_REPAIR = 'in_repair',
  SETTLED = 'settled',
  CLOSED = 'closed',
}

export const VEHICLE_ACCIDENT_STATUSES = Object.values(VehicleAccidentStatus);

export enum VehicleAccidentFault {
  OWN = 'own',
  OTHER = 'other',
  SHARED = 'shared',
  UNKNOWN = 'unknown',
}

export const VEHICLE_ACCIDENT_FAULTS = Object.values(VehicleAccidentFault);

export enum VehicleAttachmentOwner {
  VEHICLE = 'vehicle',
  ACCIDENT = 'accident',
  FUEL_ENTRY = 'fuel_entry',
  MAINTENANCE_RECORD = 'maintenance_record',
}

export const VEHICLE_ATTACHMENT_OWNERS = Object.values(VehicleAttachmentOwner);

/** Photos and documents of vehicles, accidents, receipts and workshop reports. */
export const VEHICLE_ATTACHMENT_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf',
]);

/** Default 20 MB per attachment (`BILLING_VEHICLE_ATTACHMENT_MAX_BYTES`). */
export const VEHICLE_ATTACHMENT_DEFAULT_MAX_BYTES = 20 * 1024 * 1024;

/** GPX files up to 10 MB. */
export const VEHICLE_GPX_MAX_BYTES = 10 * 1024 * 1024;

/** Positions per telematics call / per GPX track. */
export const VEHICLE_MAX_POSITIONS_PER_CALL = 5_000;
export const VEHICLE_MAX_TRACK_POINTS = 50_000;

/** Tenant settings. */
export const VEHICLE_TRIP_EDIT_DAYS_SETTING = 'BILLING_VEHICLE_TRIP_EDIT_DAYS';
export const VEHICLE_POSITION_RETENTION_DAYS_SETTING = 'BILLING_VEHICLE_POSITION_RETENTION_DAYS';
export const VEHICLE_LICENCE_CHECK_INTERVAL_MONTHS_SETTING = 'BILLING_VEHICLE_LICENCE_CHECK_INTERVAL_MONTHS';
export const VEHICLE_FUEL_EXPENSE_ACCOUNT_SETTING = 'BILLING_VEHICLE_FUEL_EXPENSE_ACCOUNT';

export const VEHICLE_TRIP_EDIT_DAYS_DEFAULT = 7;
export const VEHICLE_POSITION_RETENTION_DAYS_DEFAULT = 30;
export const VEHICLE_LICENCE_CHECK_INTERVAL_MONTHS_DEFAULT = 6;

/** Pseudo tenant id of the read-only aggregate of all tenants (TENANTS_ALLOW_GLOBAL_VIEWS). */
export const VEHICLES_ALL_TENANTS = 'all';

/** Logbook fields that make a trip "billing relevant": frozen once the trip is billed. */
export const VEHICLE_TRIP_BILLING_FIELDS = [
  'startedAt',
  'endedAt',
  'startOdometerKm',
  'endOdometerKm',
  'projectId',
  'billable',
  'tripType',
] as const;
