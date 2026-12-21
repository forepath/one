/**
 * Fleet management (admin): vehicles, logbook (Fahrtenbuch), fuel / charging, maintenance, licence checks, accidents,
 * photos / documents and the map / geocoding configuration. Mirrors the billing manager's vehicle DTOs.
 */

/** Viewed tenant of a request (`null` / omitted = own tenant, `all` = read-only aggregate of all tenants). */
export type VehicleViewTenant = string | null | undefined;

export type VehicleType =
  | 'car'
  | 'van'
  | 'lorry'
  | 'tractor_unit'
  | 'bus'
  | 'motorcycle'
  | 'trailer'
  | 'agricultural'
  | 'special'
  | 'other';

export type VehicleFuelType =
  | 'petrol'
  | 'diesel'
  | 'electric'
  | 'hybrid_petrol'
  | 'hybrid_diesel'
  | 'plug_in_hybrid'
  | 'lpg'
  | 'cng'
  | 'lng'
  | 'hydrogen'
  | 'none'
  | 'other';

export type VehicleOwnership = 'owned' | 'leased' | 'financed' | 'rented' | 'private';
export type VehicleStatus = 'active' | 'workshop' | 'inactive' | 'disposed';
export type VehicleTripType = 'business' | 'private' | 'commute';
export type VehicleTripStatus = 'complete' | 'incomplete' | 'voided';
export type VehicleTripSource = 'manual' | 'gpx' | 'telematics';
export type VehicleFuelKind = 'fuel' | 'charging';
export type VehicleEnergyType =
  | 'petrol'
  | 'diesel'
  | 'electricity'
  | 'lpg'
  | 'cng'
  | 'lng'
  | 'hydrogen'
  | 'adblue'
  | 'other';
export type VehicleEnergyUnit = 'l' | 'kwh' | 'kg';
export type VehicleFuelPaymentMethod = 'cash' | 'bank' | 'owner' | 'supplier_invoice';
export type VehicleMaintenanceKind =
  | 'general_inspection'
  | 'emissions_test'
  | 'safety_inspection'
  | 'service'
  | 'oil_change'
  | 'tyres'
  | 'brakes'
  | 'tachograph'
  | 'accident_prevention'
  | 'first_aid_kit'
  | 'other';
export type VehicleMaintenanceResult =
  | 'passed'
  | 'minor_defects'
  | 'major_defects'
  | 'dangerous_defects'
  | 'failed'
  | 'done';
export type VehicleLicenceCheckMethod = 'visual' | 'electronic';
export type VehicleLicenceCheckResult = 'valid' | 'invalid' | 'expired' | 'suspended';
export type VehicleAccidentStatus = 'reported' | 'claim_filed' | 'in_repair' | 'settled' | 'closed';
export type VehicleAccidentFault = 'own' | 'other' | 'shared' | 'unknown';
export type VehicleAttachmentOwner = 'vehicle' | 'accident' | 'fuel_entry' | 'maintenance_record';
export type VehicleDueState = 'ok' | 'due' | 'overdue';
export type VehicleDriverCheckState = 'ok' | 'due' | 'overdue' | 'invalid' | 'never_checked';

export interface VehiclePage<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

// ---- Vehicles ----

export interface Vehicle {
  id: string;
  tenantId: string;
  vehicleNumber: string;
  licensePlate: string;
  vin: string | null;
  vinCheckDigitValid: boolean | null;
  type: VehicleType | string;
  category: string | null;
  make: string | null;
  model: string | null;
  variant: string | null;
  color: string | null;
  modelYear: number | null;
  firstRegistrationOn: string | null;
  fuelType: VehicleFuelType | string;
  tankCapacityL: number | null;
  batteryCapacityKwh: number | null;
  seats: number | null;
  grossWeightKg: number | null;
  co2GKm: number | null;
  listPriceGross: number | null;
  currency: string;
  ownership: VehicleOwnership | string;
  acquiredOn: string | null;
  disposedOn: string | null;
  status: VehicleStatus | string;
  initialOdometerKm: number;
  odometerKm: number;
  odometerReadAt: string | null;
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
  dueMaintenanceCount: number;
  overdueMaintenanceCount: number;
  openAccidentCount: number;
  incompleteTripCount: number;
  createdAt: string;
  updatedAt: string;
}

/** Create / update body of a vehicle (`null` clears a field). */
export interface VehicleInput {
  licensePlate?: string;
  vin?: string | null;
  type?: string;
  category?: string | null;
  make?: string | null;
  model?: string | null;
  variant?: string | null;
  color?: string | null;
  modelYear?: number | null;
  firstRegistrationOn?: string | null;
  fuelType?: string;
  tankCapacityL?: number | null;
  batteryCapacityKwh?: number | null;
  seats?: number | null;
  grossWeightKg?: number | null;
  co2GKm?: number | null;
  listPriceGross?: number | null;
  currency?: string;
  ownership?: string;
  acquiredOn?: string | null;
  disposedOn?: string | null;
  status?: string;
  initialOdometerKm?: number;
  defaultDriverUserId?: string | null;
  defaultDriverName?: string | null;
  fixedAssetId?: string | null;
  inventoryWarehouseId?: string | null;
  insurer?: string | null;
  insurancePolicyNumber?: string | null;
  expenseAccountNumber?: string | null;
  costCenterId?: string | null;
  notes?: string | null;
}

export interface VehicleListParams {
  limit?: number;
  offset?: number;
  search?: string;
  status?: string;
  type?: string;
}

export interface VehicleOdometerInput {
  odometerKm: number;
  readAt?: string;
}

export interface VehicleSummary {
  vehicles: number;
  active: number;
  inWorkshop: number;
  maintenanceDue: number;
  maintenanceOverdue: number;
  openAccidents: number;
  incompleteTrips: number;
  driversCheckDue: number;
  kmThisMonth: number;
  unbilledTravelTrips: number;
}

export interface VehicleStatisticsParams {
  from: string;
  to: string;
  vehicleId?: string;
}

export interface VehicleStatistics {
  from: string;
  to: string;
  currency: string;
  kpis: {
    distanceKm: number;
    businessKm: number;
    privateKm: number;
    commuteKm: number;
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
    /** Business driving time at the drivers' internal cost rates (admins only; null for managers). */
    driverTimeCostNet?: number | null;
    driverTimeUnvaluedMinutes?: number | null;
  };
  series: Array<{
    month: string;
    distanceKm: number;
    businessKm: number;
    privateKm: number;
    costNet: number;
    /** Admins only; null for managers. */
    driverTimeCostNet?: number | null;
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
  unconverted: Array<{ currency: string; amount: number }>;
}

// ---- Trips (logbook) ----

export interface VehicleWaypoint {
  address?: string | null;
  lat?: number | null;
  lon?: number | null;
}

export interface VehicleTrip {
  id: string;
  tenantId: string;
  vehicleId: string;
  vehicleNumber: string | null;
  licensePlate: string | null;
  sequence: number;
  tripType: VehicleTripType | string;
  status: VehicleTripStatus | string;
  source: VehicleTripSource | string;
  driverUserId: string | null;
  driverName: string | null;
  startedAt: string;
  endedAt: string;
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
  waypoints: VehicleWaypoint[];
  route: string | null;
  purpose: string | null;
  businessPartner: string | null;
  notes: string | null;
  projectId: string | null;
  projectName: string | null;
  billable: boolean;
  invoiceId: string | null;
  invoiceNumber: string | null;
  billedAt: string | null;
  billedAmountNet: number | null;
  trackDistanceKm: number | null;
  trackPointCount: number;
  revision: number;
  editableUntil: string;
  locked: boolean;
  voidedAt: string | null;
  voidReason: string | null;
  missingFields: string[];
  odometerGapKm: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface VehicleTripListParams {
  vehicleId?: string;
  projectId?: string;
  tripType?: string;
  tripStatus?: string;
  from?: string;
  to?: string;
  unbilledOnly?: boolean;
  /** Only this driver's entries (user id, UUID v4). */
  driverUserId?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

export interface VehicleTripInput {
  vehicleId?: string;
  tripType?: string;
  startedAt?: string;
  endedAt?: string;
  startOdometerKm?: number;
  endOdometerKm?: number;
  driverUserId?: string | null;
  driverName?: string | null;
  startAddress?: string | null;
  startLat?: number | null;
  startLon?: number | null;
  endAddress?: string | null;
  endLat?: number | null;
  endLon?: number | null;
  waypoints?: VehicleWaypoint[] | null;
  route?: string | null;
  purpose?: string | null;
  businessPartner?: string | null;
  notes?: string | null;
  projectId?: string | null;
  billable?: boolean;
  /** Mandatory once the trip is locked (documented correction). */
  reason?: string | null;
}

export interface VehicleGpxImportInput {
  vehicleId: string;
  tripType?: string;
  startOdometerKm?: number;
  endOdometerKm?: number;
  purpose?: string | null;
  businessPartner?: string | null;
  projectId?: string | null;
  driverUserId?: string | null;
  driverName?: string | null;
}

export interface VehicleTripRevision {
  id: string;
  revision: number;
  changedFields: string[];
  reason: string | null;
  afterLock: boolean;
  changedByUserId: string | null;
  changedAt: string;
  snapshot: Record<string, unknown>;
}

export interface VehicleTrack {
  tripId: string;
  points: Array<{ lat: number; lon: number; recordedAt: string; speedKmh: number | null }>;
  simplified: boolean;
  totalPoints: number;
  distanceKm: number | null;
}

// ---- Fuel / charging ----

export interface VehicleFuelEntry {
  id: string;
  tenantId: string;
  vehicleId: string;
  licensePlate: string | null;
  entryNumber: string;
  kind: VehicleFuelKind | string;
  energyType: VehicleEnergyType | string;
  fueledAt: string;
  quantity: number;
  unit: VehicleEnergyUnit | string;
  odometerKm: number | null;
  fullTank: boolean;
  amountGross: number;
  vatRate: number;
  amountNet: number;
  vatAmount: number;
  currency: string;
  paymentMethod: VehicleFuelPaymentMethod | string;
  station: string | null;
  address: string | null;
  lat: number | null;
  lon: number | null;
  driverUserId: string | null;
  driverName: string | null;
  costCenterId: string | null;
  supplierInvoiceId: string | null;
  supplierInvoiceNumber: string | null;
  booksExpense: boolean;
  consumptionPer100Km: number | null;
  notes: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  attachmentCount: number;
  createdAt: string;
}

export interface VehicleFuelListParams {
  vehicleId?: string;
  from?: string;
  to?: string;
  /** Only this driver's entries (user id, UUID v4). */
  driverUserId?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

export interface VehicleFuelEntryInput {
  vehicleId: string;
  kind?: string;
  energyType: string;
  fueledAt: string;
  quantity: number;
  unit: string;
  odometerKm?: number | null;
  fullTank?: boolean;
  amountGross: number;
  vatRate?: number;
  currency?: string;
  paymentMethod?: string;
  station?: string | null;
  address?: string | null;
  lat?: number | null;
  lon?: number | null;
  driverUserId?: string | null;
  driverName?: string | null;
  costCenterId?: string | null;
  supplierInvoiceId?: string | null;
  notes?: string | null;
}

/** Fuel entries are immutable bookings: only notes and the covering supplier invoice can change. */
export interface VehicleFuelEntryUpdate {
  notes?: string | null;
  supplierInvoiceId?: string | null;
}

// ---- Maintenance ----

export interface VehicleMaintenanceItem {
  id: string;
  tenantId: string;
  vehicleId: string;
  licensePlate: string | null;
  kind: VehicleMaintenanceKind | string;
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
  dueState: VehicleDueState;
  remainingDays: number | null;
  remainingKm: number | null;
  notes: string | null;
}

export interface VehicleMaintenanceItemInput {
  vehicleId?: string;
  kind?: string;
  title?: string;
  intervalMonths?: number | null;
  intervalKm?: number | null;
  nextDueOn?: string | null;
  nextDueKm?: number | null;
  leadDays?: number;
  leadKm?: number;
  active?: boolean;
  notes?: string | null;
}

export interface VehicleMaintenanceRecord {
  id: string;
  tenantId: string;
  vehicleId: string;
  licensePlate: string | null;
  itemId: string | null;
  kind: VehicleMaintenanceKind | string;
  title: string;
  performedOn: string;
  odometerKm: number | null;
  workshop: string | null;
  result: VehicleMaintenanceResult | string | null;
  costNet: number | null;
  currency: string;
  supplierInvoiceId: string | null;
  supplierInvoiceNumber: string | null;
  notes: string | null;
  attachmentCount: number;
  createdAt: string;
}

export interface VehicleMaintenanceRecordInput {
  vehicleId?: string;
  kind?: string;
  title?: string;
  performedOn: string;
  odometerKm?: number | null;
  workshop?: string | null;
  result?: string | null;
  costNet?: number | null;
  currency?: string;
  supplierInvoiceId?: string | null;
  nextDueOn?: string | null;
  notes?: string | null;
}

export interface VehicleMaintenanceListParams {
  vehicleId?: string;
  dueOnly?: boolean;
  search?: string;
  limit?: number;
  offset?: number;
}

export interface VehicleMaintenanceRecordListParams {
  vehicleId?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

/** `checkState`: state of the latest licence check (`attention` = everything but `ok`). */
export interface VehicleDriverListParams {
  checkState?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

export interface VehicleLicenceCheckListParams {
  driverKey?: string;
  /** Only this driver's entries (user id, UUID v4). */
  driverUserId?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

// ---- Drivers / licence checks ----

export interface VehicleDriver {
  tenantId: string;
  driverKey: string;
  driverUserId: string | null;
  driverName: string;
  lastCheckedOn: string | null;
  lastResult: VehicleLicenceCheckResult | string | null;
  nextCheckDue: string | null;
  licenceExpiresOn: string | null;
  licenceClasses: string | null;
  checkState: VehicleDriverCheckState;
  tripCount: number;
}

export interface VehicleLicenceCheck {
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
  method: VehicleLicenceCheckMethod | string;
  result: VehicleLicenceCheckResult | string;
  nextCheckDue: string;
  checkedByUserId: string | null;
  notes: string | null;
  createdAt: string;
}

export interface VehicleLicenceCheckInput {
  driverUserId?: string | null;
  driverName?: string | null;
  licenceNumber?: string | null;
  licenceClasses?: string | null;
  issuingCountry?: string | null;
  licenceExpiresOn?: string | null;
  checkedOn: string;
  method?: string;
  result?: string;
  nextCheckDue?: string | null;
  notes?: string | null;
}

// ---- Accidents ----

export interface VehicleAccidentParty {
  name?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  licensePlate?: string | null;
  vehicle?: string | null;
  insurer?: string | null;
  policyNumber?: string | null;
  greenCardNumber?: string | null;
  damage?: string | null;
}

export interface VehicleAccidentWitness {
  name?: string | null;
  address?: string | null;
  phone?: string | null;
}

export interface VehicleAttachment {
  id: string;
  ownerType: VehicleAttachmentOwner | string;
  ownerId: string;
  fileName: string;
  contentType: string;
  byteSize: number;
  caption: string | null;
  isImage: boolean;
  createdAt: string;
}

export interface VehicleAccident {
  id: string;
  tenantId: string;
  vehicleId: string;
  licensePlate: string | null;
  accidentNumber: string;
  occurredAt: string;
  address: string | null;
  lat: number | null;
  lon: number | null;
  driverUserId: string | null;
  driverName: string | null;
  tripId: string | null;
  tripSequence: number | null;
  status: VehicleAccidentStatus | string;
  fault: VehicleAccidentFault | string;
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
  otherParties: VehicleAccidentParty[];
  witnesses: VehicleAccidentWitness[];
  damageDescription: string | null;
  estimatedDamage: number | null;
  repairCost: number | null;
  insuranceReimbursement: number | null;
  deductible: number | null;
  netCost: number | null;
  currency: string;
  insurer: string | null;
  insuranceClaimNumber: string | null;
  closedAt: string | null;
  notes: string | null;
  attachments: VehicleAttachment[];
  createdAt: string;
  updatedAt: string;
}

export interface VehicleAccidentListParams {
  vehicleId?: string;
  accidentStatus?: string;
  openOnly?: boolean;
  /** Only this driver's entries (user id, UUID v4). */
  driverUserId?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

export interface VehicleAccidentInput {
  vehicleId?: string;
  occurredAt?: string;
  description?: string;
  address?: string | null;
  lat?: number | null;
  lon?: number | null;
  driverUserId?: string | null;
  driverName?: string | null;
  tripId?: string | null;
  status?: string;
  fault?: string;
  circumstances?: string | null;
  conditions?: string | null;
  odometerKm?: number | null;
  injuries?: boolean;
  injuriesDescription?: string | null;
  policeInvolved?: boolean;
  policeReportNumber?: string | null;
  policeStation?: string | null;
  vehicleDrivable?: boolean;
  otherParties?: VehicleAccidentParty[];
  witnesses?: VehicleAccidentWitness[];
  damageDescription?: string | null;
  estimatedDamage?: number | null;
  repairCost?: number | null;
  insuranceReimbursement?: number | null;
  deductible?: number | null;
  currency?: string;
  insurer?: string | null;
  insuranceClaimNumber?: string | null;
  notes?: string | null;
}

// ---- Map / geocoding ----

export interface VehicleMapConfig {
  tileUrl: string;
  attribution: string;
  maxZoom: number;
  geocodingEnabled: boolean;
}

export interface VehicleGeocodeResult {
  label: string;
  lat: number;
  lon: number;
  type: string | null;
}
