import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  type VehicleTrip,
  type VehicleTripInput,
  type VehicleTripType,
  VehiclesFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDateTime } from '@forepath/decabill/frontend/ui-billing-format';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormCheckComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcListEditorComponent,
  FpcListEditorItemDirective,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import { numberInputValue } from '@forepath/shared/frontend/util-number-input';

import { BillingAdminUserSelectComponent } from '../../billing-admin-user-select/billing-admin-user-select.component';
import {
  emptyVehicleLocation,
  vehicleLocation,
  VehicleLocationFieldComponent,
  type VehicleLocationValue,
} from '../vehicle-location-field/vehicle-location-field.component';
import { VehicleRecordSelectComponent } from '../vehicle-record-select/vehicle-record-select.component';
import { VehicleSelectComponent } from '../vehicle-select/vehicle-select.component';
import {
  fromLocalInput,
  textOrNull,
  toLocalInput,
  tripTypeLabel,
  VEHICLE_TRIP_TYPES,
  vehicleMutationSuccessMessage,
} from '../vehicles-ui';

interface TripForm {
  vehicleId: string | null;
  tripType: VehicleTripType;
  startedAt: string;
  endedAt: string;
  startOdometerKm: string | number;
  endOdometerKm: string | number;
  driverUserId: string;
  driverName: string;
  start: VehicleLocationValue;
  end: VehicleLocationValue;
  waypoints: VehicleLocationValue[];
  route: string;
  purpose: string;
  businessPartner: string;
  projectId: string | null;
  billable: boolean;
  notes: string;
  reason: string;
}

function emptyForm(vehicleId: string | null, projectId: string | null = null): TripForm {
  return {
    vehicleId,
    tripType: 'business',
    startedAt: toLocalInput(new Date()),
    endedAt: '',
    startOdometerKm: '',
    endOdometerKm: '',
    driverUserId: '',
    driverName: '',
    start: emptyVehicleLocation(),
    end: emptyVehicleLocation(),
    waypoints: [],
    route: '',
    purpose: '',
    businessPartner: '',
    projectId,
    // A trip recorded for a project is billable travel unless switched off.
    billable: projectId !== null,
    notes: '',
    reason: '',
  };
}

function formFromTrip(trip: VehicleTrip): TripForm {
  return {
    vehicleId: trip.vehicleId,
    tripType: (trip.tripType as VehicleTripType) || 'business',
    startedAt: toLocalInput(trip.startedAt),
    endedAt: toLocalInput(trip.endedAt),
    startOdometerKm: trip.startOdometerKm,
    endOdometerKm: trip.endOdometerKm,
    driverUserId: trip.driverUserId ?? '',
    driverName: trip.driverName ?? '',
    start: vehicleLocation(trip.startAddress, trip.startLat, trip.startLon),
    end: vehicleLocation(trip.endAddress, trip.endLat, trip.endLon),
    waypoints: (trip.waypoints ?? []).map((w) => vehicleLocation(w.address, w.lat, w.lon)),
    route: trip.route ?? '',
    purpose: trip.purpose ?? '',
    businessPartner: trip.businessPartner ?? '',
    projectId: trip.projectId,
    billable: trip.billable,
    notes: trip.notes ?? '',
    reason: '',
  };
}

/**
 * Create / edit a logbook trip (Fahrtenbuch). Private trips carry no locations, purpose, business partner or project;
 * business trips need destination, purpose and business partner (else they stay incomplete). Locked trips (edit
 * window over) need a reason for every correction; billed trips keep times, odometer, type and project.
 */
@Component({
  selector: 'framework-vehicle-trip-form',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    BillingAdminUserSelectComponent,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcListEditorComponent,
    FpcListEditorItemDirective,
    FpcModalComponent,
    FpcModalFooterDirective,
    VehicleLocationFieldComponent,
    VehicleRecordSelectComponent,
    VehicleSelectComponent,
    FpcFormCheckComponent,
  ],
  templateUrl: './vehicle-trip-form.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class VehicleTripFormComponent {
  readonly open = model(false);
  /** Trip to edit (`null` = new trip). */
  readonly trip = input<VehicleTrip | null>(null);
  /** Preselected vehicle of a new trip. */
  readonly vehicleId = input<string | null>(null);
  /** Preselected project of a new business trip (project travel tab) and its name for the picker. */
  readonly projectId = input<string | null>(null);
  readonly projectName = input<string | null>(null);
  /** Fixed driver (e.g. employee profile): new entries get it and the driver fields are hidden. */
  readonly presetDriverUserId = input<string | null>(null);
  /** Display name stored with the preset driver. */
  readonly presetDriverName = input<string | null>(null);
  /** Emitted after the trip was saved (create or update). */
  readonly saved = output<void>();

  private readonly facade = inject(VehiclesFacade);
  private readonly notify = inject(NotifyService);

  readonly createTitle = $localize`:@@featureVehiclesTrip-create:New trip`;
  readonly editTitle = $localize`:@@featureVehiclesTrip-edit:Edit trip`;
  readonly emptyWaypoints = $localize`:@@featureVehiclesTrip-noWaypoints:No waypoints yet.`;
  private readonly waypointWord = $localize`:@@featureVehiclesTrip-waypoint:Waypoint`;
  readonly waypointItemLabel = (_waypoint: VehicleLocationValue, index: number): string =>
    `${this.waypointWord} ${index + 1}`;
  readonly types = VEHICLE_TRIP_TYPES;
  readonly typeLabel = tripTypeLabel;
  readonly dateTime = (value: string | null | undefined) => formatBillingDateTime(value ?? null);

  readonly mutating = toSignal(this.facade.mutating$, { initialValue: false });
  readonly mutationError = toSignal(this.facade.mutationError$, { initialValue: null as string | null });
  readonly viewTenantId = toSignal(this.facade.viewTenantId$, { initialValue: null as string | null });
  private readonly lastMutation = toSignal(this.facade.lastMutation$, { initialValue: null });

  form: TripForm = emptyForm(null);
  readonly submitted = signal(false);

  constructor() {
    effect(() => {
      if (this.open()) {
        untracked(() => {
          const trip = this.trip();

          this.facade.clearMutation();
          this.submitted.set(false);
          this.form = trip ? formFromTrip(trip) : emptyForm(this.vehicleId(), this.projectId());

          const presetDriverUserId = this.presetDriverUserId();

          if (!trip && presetDriverUserId) {
            this.form.driverUserId = presetDriverUserId;
            this.form.driverName = this.presetDriverName() ?? '';
          }
        });
      }
    });

    effect(() => {
      const last = this.lastMutation();

      if (last && (last.kind === 'createTrip' || last.kind === 'updateTrip')) {
        untracked(() => {
          if (this.submitted()) {
            this.submitted.set(false);
            this.notify.success(vehicleMutationSuccessMessage(last.kind));
            this.open.set(false);
            this.saved.emit();
          }
        });
      }
    });
  }

  get editing(): boolean {
    return this.trip() !== null;
  }

  /** Billed trips keep their billing relevant fields. */
  get billed(): boolean {
    const trip = this.trip();

    return Boolean(trip && (trip.billedAt || trip.invoiceId));
  }

  get locked(): boolean {
    return Boolean(this.trip()?.locked);
  }

  /** The driver fields are hidden while the driver is fixed by {@link presetDriverUserId}. */
  driverLocked(): boolean {
    const preset = this.presetDriverUserId();
    const trip = this.trip();

    return Boolean(preset) && (!trip || trip.driverUserId === preset);
  }

  get isPrivate(): boolean {
    return this.form.tripType === 'private';
  }

  get isBusiness(): boolean {
    return this.form.tripType === 'business';
  }

  /** Mandatory logbook fields of a business trip that are still empty (the trip would stay incomplete). */
  get missingBusinessFields(): boolean {
    return (
      this.isBusiness &&
      (!this.form.end.address.trim() || !this.form.purpose.trim() || !this.form.businessPartner.trim())
    );
  }

  get distance(): number | null {
    const start = numberInputValue(this.form.startOdometerKm);
    const end = numberInputValue(this.form.endOdometerKm);

    return start !== null && end !== null ? Math.round((end - start) * 10) / 10 : null;
  }

  addWaypoint(): void {
    this.form.waypoints = [...this.form.waypoints, emptyVehicleLocation()];
  }

  removeWaypoint(index: number): void {
    this.form.waypoints = this.form.waypoints.filter((_, i) => i !== index);
  }

  setWaypoint(index: number, value: VehicleLocationValue): void {
    this.form.waypoints = this.form.waypoints.map((w, i) => (i === index ? value : w));
  }

  valid(): boolean {
    const f = this.form;
    const start = fromLocalInput(f.startedAt);
    const end = fromLocalInput(f.endedAt);
    const endKm = numberInputValue(f.endOdometerKm);
    const startKm = numberInputValue(f.startOdometerKm);

    if (!f.vehicleId || !start || !end || start > end || endKm === null) return false;

    if (startKm !== null && endKm < startKm) return false;

    return !this.locked || f.reason.trim().length > 0;
  }

  submit(): void {
    if (!this.valid()) return;

    const f = this.form;
    const trip = this.trip();
    const dto: VehicleTripInput = {
      driverUserId: f.driverUserId || null,
      driverName: textOrNull(f.driverName),
      notes: textOrNull(f.notes),
    };

    if (!this.billed) {
      dto.tripType = f.tripType;
      dto.startedAt = fromLocalInput(f.startedAt);
      dto.endedAt = fromLocalInput(f.endedAt);
      dto.endOdometerKm = numberInputValue(f.endOdometerKm) ?? undefined;

      const startKm = numberInputValue(f.startOdometerKm);

      if (startKm !== null) dto.startOdometerKm = startKm;
    }

    if (this.isPrivate) {
      // Private trips record no locations, purpose or project (privacy); clear what an edit carried before.
      if (trip) {
        Object.assign(dto, {
          startAddress: null,
          startLat: null,
          startLon: null,
          endAddress: null,
          endLat: null,
          endLon: null,
          waypoints: null,
          route: null,
          purpose: null,
          businessPartner: null,
        });

        if (!this.billed) Object.assign(dto, { projectId: null, billable: false });
      }
    } else {
      Object.assign(dto, {
        startAddress: textOrNull(f.start.address),
        startLat: f.start.lat,
        startLon: f.start.lon,
        endAddress: textOrNull(f.end.address),
        endLat: f.end.lat,
        endLon: f.end.lon,
        waypoints: f.waypoints
          .filter((w) => w.address.trim() || (w.lat !== null && w.lon !== null))
          .map((w) => ({ address: textOrNull(w.address), lat: w.lat, lon: w.lon })),
        route: textOrNull(f.route),
        purpose: textOrNull(f.purpose),
        businessPartner: textOrNull(f.businessPartner),
      });

      if (!this.billed) {
        dto.projectId = this.isBusiness ? f.projectId || null : null;
        dto.billable = this.isBusiness && Boolean(f.projectId) && f.billable;
      }
    }

    if (trip && this.locked) dto.reason = f.reason.trim();

    this.submitted.set(true);

    if (trip) {
      this.facade.mutate({ kind: 'updateTrip', id: trip.id, dto });
    } else {
      this.facade.mutate({ kind: 'createTrip', dto: { ...dto, vehicleId: f.vehicleId ?? undefined } });
    }
  }
}
