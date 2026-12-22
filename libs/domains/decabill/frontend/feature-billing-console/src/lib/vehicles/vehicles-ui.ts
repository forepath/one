import type {
  Vehicle,
  VehicleAccidentFault,
  VehicleAccidentStatus,
  VehicleDriverCheckState,
  VehicleDueState,
  VehicleEnergyType,
  VehicleEnergyUnit,
  VehicleFuelKind,
  VehicleFuelPaymentMethod,
  VehicleFuelType,
  VehicleLicenceCheckMethod,
  VehicleLicenceCheckResult,
  VehicleMaintenanceKind,
  VehicleMaintenanceResult,
  VehicleMutationKind,
  VehicleOwnership,
  VehicleResource,
  VehicleStatistics,
  VehicleStatus,
  VehicleTrip,
  VehicleTripStatus,
  VehicleTripType,
  VehicleType,
} from '@forepath/decabill/frontend/data-access-billing-console';
import type { FpcBadgeTone, FpcTableState } from '@forepath/shared/frontend/ui-components';

import { accountingDonutChart, accountingMonthLabel, accountingSeriesChart } from '../accounting/accounting-ui';
import { billingLocale } from '../billing-format';

/** Pseudo tenant id of the read-only aggregate of all tenants. */
export const VEHICLES_ALL_TENANTS = 'all';

/** Initial value of `toSignal(facade.xxx$)` resource signals. */
export function emptyVehicleResource<T>(): VehicleResource<T> {
  return { data: null, loading: false, error: null, loaded: false };
}

/** A state shown as badge (`fpc-badge [tone] [icon]`) or table state column. */
export interface VehicleBadge {
  label: string;
  tone: FpcBadgeTone;
  icon?: string;
}

function lookup(labels: Record<string, string>, value: string | null | undefined): string {
  if (!value) return '-';

  return labels[value] ?? value;
}

// ---- Vehicles ----

export const VEHICLE_TYPES: readonly VehicleType[] = [
  'car',
  'van',
  'lorry',
  'tractor_unit',
  'bus',
  'motorcycle',
  'trailer',
  'agricultural',
  'special',
  'other',
];

export const VEHICLE_CATEGORIES: readonly string[] = [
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
];

export const VEHICLE_FUEL_TYPES: readonly VehicleFuelType[] = [
  'petrol',
  'diesel',
  'electric',
  'hybrid_petrol',
  'hybrid_diesel',
  'plug_in_hybrid',
  'lpg',
  'cng',
  'lng',
  'hydrogen',
  'none',
  'other',
];

export const VEHICLE_OWNERSHIPS: readonly VehicleOwnership[] = ['owned', 'leased', 'financed', 'rented', 'private'];
export const VEHICLE_STATUSES: readonly VehicleStatus[] = ['active', 'workshop', 'inactive', 'disposed'];

export function vehicleTypeLabel(type: string | null | undefined): string {
  return lookup(
    {
      car: $localize`:@@featureVehicles-typeCar:Car`,
      van: $localize`:@@featureVehicles-typeVan:Van`,
      lorry: $localize`:@@featureVehicles-typeLorry:Lorry`,
      tractor_unit: $localize`:@@featureVehicles-typeTractorUnit:Tractor unit`,
      bus: $localize`:@@featureVehicles-typeBus:Bus`,
      motorcycle: $localize`:@@featureVehicles-typeMotorcycle:Motorcycle`,
      trailer: $localize`:@@featureVehicles-typeTrailer:Trailer`,
      agricultural: $localize`:@@featureVehicles-typeAgricultural:Agricultural vehicle`,
      special: $localize`:@@featureVehicles-typeSpecial:Special purpose vehicle`,
      other: $localize`:@@featureVehicles-typeOther:Other`,
    },
    type,
  );
}

export function vehicleTypeIcon(type: string | null | undefined): string {
  const icons: Record<string, string> = {
    car: 'car-front',
    van: 'truck-front',
    lorry: 'truck',
    tractor_unit: 'truck',
    bus: 'bus-front',
    motorcycle: 'bicycle',
    trailer: 'truck-flatbed',
    agricultural: 'truck-flatbed',
    special: 'cone-striped',
  };

  return icons[type ?? ''] ?? 'truck';
}

export function vehicleFuelTypeLabel(type: string | null | undefined): string {
  return lookup(
    {
      petrol: $localize`:@@featureVehicles-fuelPetrol:Petrol`,
      diesel: $localize`:@@featureVehicles-fuelDiesel:Diesel`,
      electric: $localize`:@@featureVehicles-fuelElectric:Electric`,
      hybrid_petrol: $localize`:@@featureVehicles-fuelHybridPetrol:Hybrid (petrol)`,
      hybrid_diesel: $localize`:@@featureVehicles-fuelHybridDiesel:Hybrid (diesel)`,
      plug_in_hybrid: $localize`:@@featureVehicles-fuelPlugInHybrid:Plug-in hybrid`,
      lpg: $localize`:@@featureVehicles-fuelLpg:LPG`,
      cng: $localize`:@@featureVehicles-fuelCng:CNG`,
      lng: $localize`:@@featureVehicles-fuelLng:LNG`,
      hydrogen: $localize`:@@featureVehicles-fuelHydrogen:Hydrogen`,
      none: $localize`:@@featureVehicles-fuelNone:None`,
      other: $localize`:@@featureVehicles-fuelOther:Other`,
    },
    type,
  );
}

export function vehicleOwnershipLabel(ownership: string | null | undefined): string {
  return lookup(
    {
      owned: $localize`:@@featureVehicles-ownershipOwned:Owned`,
      leased: $localize`:@@featureVehicles-ownershipLeased:Leased`,
      financed: $localize`:@@featureVehicles-ownershipFinanced:Financed`,
      rented: $localize`:@@featureVehicles-ownershipRented:Rented`,
      private: $localize`:@@featureVehicles-ownershipPrivate:Private vehicle (mileage allowance)`,
    },
    ownership,
  );
}

export function vehicleStatusLabel(status: string | null | undefined): string {
  return lookup(
    {
      active: $localize`:@@featureVehicles-statusActive:Active`,
      workshop: $localize`:@@featureVehicles-statusWorkshop:In the workshop`,
      inactive: $localize`:@@featureVehicles-statusInactive:Inactive`,
      disposed: $localize`:@@featureVehicles-statusDisposed:Disposed`,
    },
    status,
  );
}

export function vehicleStatusBadge(status: string | null | undefined): VehicleBadge {
  const tones: Record<string, VehicleBadge['tone']> = {
    active: 'success',
    workshop: 'warning',
    inactive: 'neutral',
    disposed: 'neutral',
  };
  const icons: Record<string, string> = {
    active: 'check-circle-fill',
    workshop: 'wrench',
    inactive: 'pause-circle',
    disposed: 'archive',
  };

  return { label: vehicleStatusLabel(status), tone: tones[status ?? ''] ?? 'neutral', icon: icons[status ?? ''] };
}

/** `B-AB 123 (VW Golf)`. */
export function vehicleLabel(vehicle: Pick<Vehicle, 'licensePlate' | 'make' | 'model'> | null | undefined): string {
  if (!vehicle) return '-';

  const name = [vehicle.make, vehicle.model].filter(Boolean).join(' ');

  return name ? `${vehicle.licensePlate} (${name})` : vehicle.licensePlate;
}

// ---- Trips ----

export const VEHICLE_TRIP_TYPES: readonly VehicleTripType[] = ['business', 'private', 'commute'];
export const VEHICLE_TRIP_STATUSES: readonly VehicleTripStatus[] = ['complete', 'incomplete', 'voided'];

export function tripTypeLabel(type: string | null | undefined): string {
  return lookup(
    {
      business: $localize`:@@featureVehicles-tripBusiness:Business trip`,
      private: $localize`:@@featureVehicles-tripPrivate:Private trip`,
      commute: $localize`:@@featureVehicles-tripCommute:Home to work`,
    },
    type,
  );
}

export function tripTypeBadge(type: string | null | undefined): VehicleBadge {
  const tones: Record<string, VehicleBadge['tone']> = { business: 'primary', private: 'neutral', commute: 'info' };
  const icons: Record<string, string> = { business: 'briefcase', private: 'house-heart', commute: 'house-door' };

  return { label: tripTypeLabel(type), tone: tones[type ?? ''] ?? 'neutral', icon: icons[type ?? ''] };
}

export function tripStatusLabel(status: string | null | undefined): string {
  return lookup(
    {
      complete: $localize`:@@featureVehicles-tripComplete:Complete`,
      incomplete: $localize`:@@featureVehicles-tripIncomplete:Incomplete`,
      voided: $localize`:@@featureVehicles-tripVoided:Voided`,
    },
    status,
  );
}

export function tripStatusState(status: string | null | undefined): FpcTableState {
  const states: Record<string, FpcTableState> = {
    complete: { label: tripStatusLabel('complete'), tone: 'success', icon: 'check-circle-fill' },
    incomplete: { label: tripStatusLabel('incomplete'), tone: 'warning', icon: 'exclamation-triangle-fill' },
    voided: { label: tripStatusLabel('voided'), tone: 'neutral', icon: 'slash-circle' },
  };

  return states[status ?? ''] ?? { label: tripStatusLabel(status), tone: 'neutral' };
}

export function tripSourceLabel(source: string | null | undefined): string {
  return lookup(
    {
      manual: $localize`:@@featureVehicles-sourceManual:Manual`,
      gpx: $localize`:@@featureVehicles-sourceGpx:GPX import`,
      telematics: $localize`:@@featureVehicles-sourceTelematics:Telematics`,
    },
    source,
  );
}

/** Readable name of a logbook field (missing fields, changed fields of a revision). */
export function tripFieldLabel(field: string): string {
  return lookup(
    {
      tripType: $localize`:@@featureVehicles-fieldTripType:Trip type`,
      startedAt: $localize`:@@featureVehicles-fieldStartedAt:Start`,
      endedAt: $localize`:@@featureVehicles-fieldEndedAt:End`,
      startOdometerKm: $localize`:@@featureVehicles-fieldStartOdometer:Start odometer`,
      endOdometerKm: $localize`:@@featureVehicles-fieldEndOdometer:End odometer`,
      driverUserId: $localize`:@@featureVehicles-fieldDriver:Driver`,
      driverName: $localize`:@@featureVehicles-fieldDriver:Driver`,
      startAddress: $localize`:@@featureVehicles-fieldStartAddress:Start address`,
      endAddress: $localize`:@@featureVehicles-fieldEndAddress:Destination`,
      startLat: $localize`:@@featureVehicles-fieldStartAddress:Start address`,
      startLon: $localize`:@@featureVehicles-fieldStartAddress:Start address`,
      endLat: $localize`:@@featureVehicles-fieldEndAddress:Destination`,
      endLon: $localize`:@@featureVehicles-fieldEndAddress:Destination`,
      waypoints: $localize`:@@featureVehicles-fieldWaypoints:Waypoints`,
      route: $localize`:@@featureVehicles-fieldRoute:Route`,
      purpose: $localize`:@@featureVehicles-fieldPurpose:Purpose`,
      businessPartner: $localize`:@@featureVehicles-fieldBusinessPartner:Business partner`,
      notes: $localize`:@@featureVehicles-fieldNotes:Notes`,
      projectId: $localize`:@@featureVehicles-fieldProject:Project`,
      billable: $localize`:@@featureVehicles-fieldBillable:Billable`,
      vehicleId: $localize`:@@featureVehicles-fieldVehicle:Vehicle`,
    },
    field,
  );
}

/** Distinct readable names of logbook fields (`driverUserId` + `driverName` → one "Driver"). */
export function tripFieldLabels(fields: readonly string[] | null | undefined): string[] {
  return [...new Set((fields ?? []).map(tripFieldLabel))];
}

/** Trip time range `Oct 9, 2026, 8:00 AM - 9:15 AM`. */
export function tripPeriodLabel(trip: Pick<VehicleTrip, 'startedAt' | 'endedAt'>): string {
  const start = new Date(trip.startedAt);
  const end = new Date(trip.endedAt);

  if (Number.isNaN(start.getTime())) return '-';

  const date = new Intl.DateTimeFormat(billingLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(start);
  const sameDay = !Number.isNaN(end.getTime()) && start.toDateString() === end.toDateString();
  const endLabel = Number.isNaN(end.getTime())
    ? ''
    : new Intl.DateTimeFormat(
        billingLocale(),
        sameDay ? { timeStyle: 'short' } : { dateStyle: 'medium', timeStyle: 'short' },
      ).format(end);

  return endLabel ? `${date} - ${endLabel}` : date;
}

// ---- Fuel / charging ----

export const VEHICLE_FUEL_KINDS: readonly VehicleFuelKind[] = ['fuel', 'charging'];
export const VEHICLE_ENERGY_TYPES: readonly VehicleEnergyType[] = [
  'petrol',
  'diesel',
  'electricity',
  'lpg',
  'cng',
  'lng',
  'hydrogen',
  'adblue',
  'other',
];
export const VEHICLE_ENERGY_UNITS: readonly VehicleEnergyUnit[] = ['l', 'kwh', 'kg'];
export const VEHICLE_PAYMENT_METHODS: readonly VehicleFuelPaymentMethod[] = [
  'bank',
  'cash',
  'owner',
  'supplier_invoice',
];

export function fuelKindLabel(kind: string | null | undefined): string {
  return lookup(
    {
      fuel: $localize`:@@featureVehicles-kindFuel:Refuelling`,
      charging: $localize`:@@featureVehicles-kindCharging:Charging`,
    },
    kind,
  );
}

export function energyTypeLabel(type: string | null | undefined): string {
  return lookup(
    {
      petrol: $localize`:@@featureVehicles-fuelPetrol:Petrol`,
      diesel: $localize`:@@featureVehicles-fuelDiesel:Diesel`,
      electricity: $localize`:@@featureVehicles-energyElectricity:Electricity`,
      lpg: $localize`:@@featureVehicles-fuelLpg:LPG`,
      cng: $localize`:@@featureVehicles-fuelCng:CNG`,
      lng: $localize`:@@featureVehicles-fuelLng:LNG`,
      hydrogen: $localize`:@@featureVehicles-fuelHydrogen:Hydrogen`,
      adblue: $localize`:@@featureVehicles-energyAdblue:AdBlue`,
      other: $localize`:@@featureVehicles-fuelOther:Other`,
    },
    type,
  );
}

export function energyUnitLabel(unit: string | null | undefined): string {
  return lookup({ l: 'l', kwh: 'kWh', kg: 'kg' }, unit);
}

/** Default unit of an energy type (electricity in kWh, gases in kg, liquids in litres). */
export function defaultEnergyUnit(type: string): VehicleEnergyUnit {
  if (type === 'electricity') return 'kwh';

  if (type === 'cng' || type === 'lng' || type === 'hydrogen') return 'kg';

  return 'l';
}

/** Default energy type of a vehicle's fuel type. */
export function defaultEnergyType(fuelType: string | null | undefined): VehicleEnergyType {
  const map: Record<string, VehicleEnergyType> = {
    petrol: 'petrol',
    hybrid_petrol: 'petrol',
    plug_in_hybrid: 'petrol',
    diesel: 'diesel',
    hybrid_diesel: 'diesel',
    electric: 'electricity',
    lpg: 'lpg',
    cng: 'cng',
    lng: 'lng',
    hydrogen: 'hydrogen',
  };

  return map[fuelType ?? ''] ?? 'petrol';
}

export function paymentMethodLabel(method: string | null | undefined): string {
  return lookup(
    {
      cash: $localize`:@@featureVehicles-payCash:Cash`,
      bank: $localize`:@@featureVehicles-payBank:Company account / card`,
      owner: $localize`:@@featureVehicles-payOwner:Paid privately (owner contribution)`,
      supplier_invoice: $localize`:@@featureVehicles-paySupplierInvoice:Supplier invoice (fuel card)`,
    },
    method,
  );
}

// ---- Maintenance ----

export const VEHICLE_MAINTENANCE_KINDS: readonly VehicleMaintenanceKind[] = [
  'general_inspection',
  'emissions_test',
  'safety_inspection',
  'service',
  'oil_change',
  'tyres',
  'brakes',
  'tachograph',
  'accident_prevention',
  'first_aid_kit',
  'other',
];
export const VEHICLE_MAINTENANCE_RESULTS: readonly VehicleMaintenanceResult[] = [
  'done',
  'passed',
  'minor_defects',
  'major_defects',
  'dangerous_defects',
  'failed',
];

export function maintenanceKindLabel(kind: string | null | undefined): string {
  return lookup(
    {
      general_inspection: $localize`:@@featureVehicles-mkGeneralInspection:General inspection`,
      emissions_test: $localize`:@@featureVehicles-mkEmissions:Emissions test`,
      safety_inspection: $localize`:@@featureVehicles-mkSafety:Safety inspection`,
      service: $localize`:@@featureVehicles-mkService:Service`,
      oil_change: $localize`:@@featureVehicles-mkOil:Oil change`,
      tyres: $localize`:@@featureVehicles-mkTyres:Tyres`,
      brakes: $localize`:@@featureVehicles-mkBrakes:Brakes`,
      tachograph: $localize`:@@featureVehicles-mkTachograph:Tachograph inspection`,
      accident_prevention: $localize`:@@featureVehicles-mkAccidentPrevention:Accident prevention inspection (UVV)`,
      first_aid_kit: $localize`:@@featureVehicles-mkFirstAid:First aid kit`,
      other: $localize`:@@featureVehicles-typeOther:Other`,
    },
    kind,
  );
}

export function maintenanceResultLabel(result: string | null | undefined): string {
  return lookup(
    {
      done: $localize`:@@featureVehicles-resultDone:Done`,
      passed: $localize`:@@featureVehicles-resultPassed:Passed`,
      minor_defects: $localize`:@@featureVehicles-resultMinor:Minor defects`,
      major_defects: $localize`:@@featureVehicles-resultMajor:Major defects`,
      dangerous_defects: $localize`:@@featureVehicles-resultDangerous:Dangerous defects`,
      failed: $localize`:@@featureVehicles-resultFailed:Failed`,
    },
    result,
  );
}

export function maintenanceResultBadge(result: string | null | undefined): VehicleBadge | null {
  if (!result) return null;

  const tones: Record<string, VehicleBadge['tone']> = {
    done: 'success',
    passed: 'success',
    minor_defects: 'warning',
    major_defects: 'danger',
    dangerous_defects: 'danger',
    failed: 'danger',
  };

  return { label: maintenanceResultLabel(result), tone: tones[result] ?? 'neutral' };
}

export function dueStateLabel(state: VehicleDueState | string | null | undefined): string {
  return lookup(
    {
      ok: $localize`:@@featureVehicles-dueOk:OK`,
      due: $localize`:@@featureVehicles-dueDue:Due soon`,
      overdue: $localize`:@@featureVehicles-dueOverdue:Overdue`,
    },
    state,
  );
}

export function dueStateState(state: VehicleDueState | string | null | undefined): FpcTableState {
  const states: Record<string, FpcTableState> = {
    ok: { label: dueStateLabel('ok'), tone: 'success', icon: 'check-circle-fill' },
    due: { label: dueStateLabel('due'), tone: 'warning', icon: 'clock-history' },
    overdue: { label: dueStateLabel('overdue'), tone: 'danger', icon: 'exclamation-octagon-fill' },
  };

  return states[state ?? ''] ?? { label: dueStateLabel(state), tone: 'neutral' };
}

// ---- Drivers / licence checks ----

export const VEHICLE_LICENCE_RESULTS: readonly VehicleLicenceCheckResult[] = [
  'valid',
  'invalid',
  'expired',
  'suspended',
];
export const VEHICLE_LICENCE_METHODS: readonly VehicleLicenceCheckMethod[] = ['visual', 'electronic'];

export function licenceResultLabel(result: string | null | undefined): string {
  return lookup(
    {
      valid: $localize`:@@featureVehicles-licenceValid:Valid`,
      invalid: $localize`:@@featureVehicles-licenceInvalid:Invalid`,
      expired: $localize`:@@featureVehicles-licenceExpired:Expired`,
      suspended: $localize`:@@featureVehicles-licenceSuspended:Suspended`,
    },
    result,
  );
}

export function licenceResultBadge(result: string | null | undefined): VehicleBadge | null {
  if (!result) return null;

  return { label: licenceResultLabel(result), tone: result === 'valid' ? 'success' : 'danger' };
}

export function licenceMethodLabel(method: string | null | undefined): string {
  return lookup(
    {
      visual: $localize`:@@featureVehicles-methodVisual:Visual inspection`,
      electronic: $localize`:@@featureVehicles-methodElectronic:Electronic check`,
    },
    method,
  );
}

export function driverCheckState(state: VehicleDriverCheckState | string | null | undefined): FpcTableState {
  const states: Record<string, FpcTableState> = {
    ok: { label: $localize`:@@featureVehicles-checkOk:Checked`, tone: 'success', icon: 'check-circle-fill' },
    due: { label: $localize`:@@featureVehicles-checkDue:Check due soon`, tone: 'warning', icon: 'clock-history' },
    overdue: {
      label: $localize`:@@featureVehicles-checkOverdue:Check overdue`,
      tone: 'danger',
      icon: 'exclamation-octagon-fill',
    },
    invalid: {
      label: $localize`:@@featureVehicles-checkInvalid:Licence invalid`,
      tone: 'danger',
      icon: 'x-octagon-fill',
    },
    never_checked: {
      label: $localize`:@@featureVehicles-checkNever:Never checked`,
      tone: 'warning',
      icon: 'question-circle',
    },
  };

  return states[state ?? ''] ?? { label: state ?? '-', tone: 'neutral' };
}

// ---- Accidents ----

export const VEHICLE_ACCIDENT_STATUSES: readonly VehicleAccidentStatus[] = [
  'reported',
  'claim_filed',
  'in_repair',
  'settled',
  'closed',
];
export const VEHICLE_ACCIDENT_FAULTS: readonly VehicleAccidentFault[] = ['unknown', 'own', 'other', 'shared'];

export function accidentStatusLabel(status: string | null | undefined): string {
  return lookup(
    {
      reported: $localize`:@@featureVehicles-accReported:Reported`,
      claim_filed: $localize`:@@featureVehicles-accClaimFiled:Claim filed`,
      in_repair: $localize`:@@featureVehicles-accInRepair:In repair`,
      settled: $localize`:@@featureVehicles-accSettled:Settled`,
      closed: $localize`:@@featureVehicles-accClosed:Closed`,
    },
    status,
  );
}

export function accidentStatusState(status: string | null | undefined): FpcTableState {
  const states: Record<string, FpcTableState> = {
    reported: { label: accidentStatusLabel('reported'), tone: 'danger', icon: 'exclamation-diamond-fill' },
    claim_filed: { label: accidentStatusLabel('claim_filed'), tone: 'warning', icon: 'file-earmark-text' },
    in_repair: { label: accidentStatusLabel('in_repair'), tone: 'info', icon: 'wrench' },
    settled: { label: accidentStatusLabel('settled'), tone: 'success', icon: 'cash-coin' },
    closed: { label: accidentStatusLabel('closed'), tone: 'neutral', icon: 'check-circle' },
  };

  return states[status ?? ''] ?? { label: accidentStatusLabel(status), tone: 'neutral' };
}

export function accidentFaultLabel(fault: string | null | undefined): string {
  return lookup(
    {
      own: $localize`:@@featureVehicles-faultOwn:Own fault`,
      other: $localize`:@@featureVehicles-faultOther:Other party at fault`,
      shared: $localize`:@@featureVehicles-faultShared:Shared fault`,
      unknown: $localize`:@@featureVehicles-faultUnknown:Not yet known`,
    },
    fault,
  );
}

// ---- Formatting ----

/** Kilometres in the app locale (`12,345 km`); `null` → `-`. */
export function formatKm(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '-';

  return `${Number(value).toLocaleString(billingLocale(), { maximumFractionDigits: digits })} km`;
}

/** Plain number in the app locale. */
export function formatVehicleNumber(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '-';

  return Number(value).toLocaleString(billingLocale(), { maximumFractionDigits: digits });
}

/** Percent value (already in percent, `12.5` → `12.5 %`). */
export function formatVehiclePercent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '-';

  return `${Number(value).toLocaleString(billingLocale(), { maximumFractionDigits: 1 })} %`;
}

/** Duration `1 h 05 min`. */
export function formatDuration(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes)) return '-';

  const total = Math.max(0, Math.round(minutes));
  const hours = Math.floor(total / 60);
  const rest = total % 60;

  return hours > 0 ? `${hours} h ${String(rest).padStart(2, '0')} min` : `${rest} min`;
}

/** File size `1.2 MB`. */
export function formatFileSize(bytes: number | null | undefined): string {
  if (!bytes || bytes < 0) return '0 B';

  if (bytes < 1024) return `${bytes} B`;

  if (bytes < 1024 * 1024) return `${(bytes / 1024).toLocaleString(billingLocale(), { maximumFractionDigits: 0 })} KB`;

  return `${(bytes / 1024 / 1024).toLocaleString(billingLocale(), { maximumFractionDigits: 1 })} MB`;
}

/** ISO date-time → `datetime-local` input value (local time, minutes). */
export function toLocalInput(value: string | Date | null | undefined): string {
  if (!value) return '';

  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) return '';

  const pad = (n: number) => String(n).padStart(2, '0');

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(
    date.getMinutes(),
  )}`;
}

/** `datetime-local` input value → ISO string (`undefined` when empty / invalid). */
export function fromLocalInput(value: string | null | undefined): string | undefined {
  if (!value) return undefined;

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

/** Today as `YYYY-MM-DD` (local). */
export function vehicleToday(): string {
  return toLocalInput(new Date()).slice(0, 10);
}

/** `YYYY-01-01` of the current year. */
export function vehicleYearStart(): string {
  return `${new Date().getFullYear()}-01-01`;
}

/** Trimmed text or `null` (clears the field). */
export function textOrNull(value: string | null | undefined): string | null {
  const text = (value ?? '').trim();

  return text ? text : null;
}

/** Saves a downloaded file. */
export function saveVehicleBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');

  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

// ---- Charts ----

/** Kilometres per month by trip type. */
export function vehicleDistanceChart(stats: VehicleStatistics | null) {
  const series = stats?.series ?? [];

  return accountingSeriesChart(
    'bar',
    series.map((p) => accountingMonthLabel(p.month)),
    [
      { name: tripTypeLabel('business'), data: series.map((p) => p.businessKm) },
      { name: tripTypeLabel('private'), data: series.map((p) => p.privateKm) },
      {
        name: tripTypeLabel('commute'),
        data: series.map((p) => Math.max(0, Math.round((p.distanceKm - p.businessKm - p.privateKm) * 10) / 10)),
      },
    ],
    { stacked: true, colors: ['var(--bs-primary)', 'var(--bs-secondary)', 'var(--bs-info)'] },
  );
}

/** Vehicle costs (net) per month. */
export function vehicleCostChart(stats: VehicleStatistics | null) {
  const series = stats?.series ?? [];
  // Driver time (admins only; null for managers): calculated at the drivers' internal cost rates, a separate line
  // that is not part of the costs.
  const withDriverTime = series.some((p) => p.driverTimeCostNet !== null && p.driverTimeCostNet !== undefined);

  return accountingSeriesChart(
    'line',
    series.map((p) => accountingMonthLabel(p.month)),
    [
      { name: $localize`:@@featureVehicles-chartCost:Costs (net)`, data: series.map((p) => p.costNet) },
      ...(withDriverTime
        ? [
            {
              name: $localize`:@@featureVehicles-chartDriverTime:Driver time (internal, calculated)`,
              data: series.map((p) => p.driverTimeCostNet ?? 0),
            },
          ]
        : []),
    ],
    {
      money: true,
      currency: stats?.currency,
      colors: withDriverTime ? ['var(--bs-danger)', 'var(--bs-info)'] : ['var(--bs-danger)'],
    },
  );
}

/** Kilometres by trip type. */
export function vehicleTripTypeChart(stats: VehicleStatistics | null, dark: boolean) {
  const rows = (stats?.byTripType ?? []).filter((r) => r.distanceKm > 0);

  return accountingDonutChart(
    rows.map((r) => tripTypeLabel(r.tripType)),
    rows.map((r) => Math.round(r.distanceKm * 10) / 10),
    { dark },
  );
}

/** Success toast text of a fleet write (shown by the component that started it, after its dialog closed). */
export function vehicleMutationSuccessMessage(kind: VehicleMutationKind): string {
  switch (kind) {
    case 'createVehicle':
    case 'updateVehicle':
      return $localize`:@@featureVehicles-toastVehicleSaved:Vehicle saved.`;
    case 'deleteVehicle':
      return $localize`:@@featureVehicles-toastVehicleDeleted:Vehicle deleted.`;
    case 'recordOdometer':
      return $localize`:@@featureVehicles-toastOdometerRecorded:Odometer reading recorded.`;
    case 'createTrip':
    case 'updateTrip':
      return $localize`:@@featureVehicles-toastTripSaved:Trip saved.`;
    case 'voidTrip':
      return $localize`:@@featureVehicles-toastTripVoided:Trip voided.`;
    case 'importGpx':
      return $localize`:@@featureVehicles-toastGpxImported:GPX track imported as a new trip.`;
    case 'attachTrack':
      return $localize`:@@featureVehicles-toastTrackAttached:GPS track attached.`;
    case 'createFuel':
    case 'updateFuel':
      return $localize`:@@featureVehicles-toastFuelSaved:Fuel entry saved.`;
    case 'voidFuel':
      return $localize`:@@featureVehicles-toastFuelVoided:Fuel entry voided.`;
    case 'createMaintenanceItem':
    case 'updateMaintenanceItem':
      return $localize`:@@featureVehicles-toastMaintenanceItemSaved:Maintenance item saved.`;
    case 'deleteMaintenanceItem':
      return $localize`:@@featureVehicles-toastMaintenanceItemDeleted:Maintenance item deleted.`;
    case 'completeMaintenanceItem':
    case 'createMaintenanceRecord':
      return $localize`:@@featureVehicles-toastMaintenanceRecordSaved:Maintenance recorded.`;
    case 'deleteMaintenanceRecord':
      return $localize`:@@featureVehicles-toastMaintenanceRecordDeleted:Maintenance record deleted.`;
    case 'createLicenceCheck':
      return $localize`:@@featureVehicles-toastLicenceCheckRecorded:Licence check recorded.`;
    case 'deleteLicenceCheck':
      return $localize`:@@featureVehicles-toastLicenceCheckDeleted:Licence check deleted.`;
    case 'createAccident':
    case 'updateAccident':
      return $localize`:@@featureVehicles-toastAccidentSaved:Accident saved.`;
    case 'deleteAccident':
      return $localize`:@@featureVehicles-toastAccidentDeleted:Accident deleted.`;
    case 'uploadAttachment':
      return $localize`:@@featureVehicles-toastFileUploaded:File uploaded.`;
    case 'deleteAttachment':
      return $localize`:@@featureVehicles-toastFileDeleted:File deleted.`;
  }
}

/** Success toast text after an accident moved to its next status. */
export function accidentStatusChangedMessage(status: string): string {
  const label = accidentStatusLabel(status);

  return $localize`:@@featureVehicles-toastAccidentStatus:Accident status set to ${label}:status:.`;
}
