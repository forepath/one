import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  type VehicleTrack,
  type VehicleTrip,
  type VehicleTripRevision,
  VehiclesFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDateTime, formatBillingMoney } from '@forepath/decabill/frontend/ui-billing-format';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcEmptyStateComponent,
  FpcItemCardComponent,
  FpcKeyValueListComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  type FpcKeyValueItem,
} from '@forepath/shared/frontend/ui-components';

import { vehicleMapPoint, vehicleTripMarkers, vehicleTripRoute, type VehicleMapPoint } from '../vehicle-geo';
import { VehicleMapComponent } from '../vehicle-map/vehicle-map.component';
import {
  emptyVehicleResource,
  formatDuration,
  formatKm,
  tripFieldLabels,
  tripPeriodLabel,
  tripSourceLabel,
  tripStatusState,
  tripTypeBadge,
  vehicleMutationSuccessMessage,
} from '../vehicles-ui';

/**
 * One logbook trip: badges (type, status, odometer gap, lock, billing), missing fields, map (recorded GPS track or the
 * straight route), all logbook fields and the revision history (every correction with its reason). Edit, void and
 * "attach GPX track" are reported to the host list.
 */
@Component({
  selector: 'framework-vehicle-trip-detail',
  standalone: true,
  imports: [
    CommonModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcEmptyStateComponent,
    FpcItemCardComponent,
    FpcKeyValueListComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    VehicleMapComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './vehicle-trip-detail.component.html',
})
export class VehicleTripDetailComponent {
  readonly open = model(false);
  readonly tripId = input<string | null>(null);
  readonly readOnly = input(false);
  readonly edit = output<VehicleTrip>();
  readonly voidTrip = output<VehicleTrip>();

  private readonly facade = inject(VehiclesFacade);
  private readonly notify = inject(NotifyService);
  private readonly trackInput = viewChild<ElementRef<HTMLInputElement>>('trackInput');

  readonly title = $localize`:@@featureVehiclesTripDetail-title:Trip`;
  readonly revisionsTitle = $localize`:@@featureVehiclesTripDetail-revisions:Revision history`;
  readonly gapLabel = $localize`:@@featureVehiclesTripDetail-gap:Odometer gap`;
  readonly missingLabel = $localize`:@@featureVehiclesTripDetail-missing:Missing for the logbook`;
  readonly lockedLabel = $localize`:@@featureVehiclesTripDetail-locked:Locked`;
  readonly billedLabel = $localize`:@@featureVehiclesTripDetail-billed:Billed`;
  readonly afterLockLabel = $localize`:@@featureVehiclesTripDetail-afterLock:After lock`;
  readonly attachTrackLabel = $localize`:@@featureVehiclesTripDetail-attachTrack:Attach GPX track`;
  readonly typeBadge = tripTypeBadge;
  readonly statusState = tripStatusState;
  readonly fieldLabels = tripFieldLabels;
  readonly km = formatKm;
  readonly dateTime = (value: string | null | undefined) => formatBillingDateTime(value ?? null);

  private readonly tripResource = toSignal(this.facade.trip$, { initialValue: emptyVehicleResource<VehicleTrip>() });
  private readonly revisionsResource = toSignal(this.facade.tripRevisions$, {
    initialValue: emptyVehicleResource<VehicleTripRevision[]>(),
  });
  private readonly trackResource = toSignal(this.facade.tripTrack$, {
    initialValue: emptyVehicleResource<VehicleTrack>(),
  });
  readonly mutating = toSignal(this.facade.mutating$, { initialValue: false });
  readonly mutationError = toSignal(this.facade.mutationError$, { initialValue: null as string | null });
  readonly mutationKind = toSignal(this.facade.mutationKind$, { initialValue: null });
  private readonly lastMutation = toSignal(this.facade.lastMutation$, { initialValue: null });
  /** A track upload of this dialog is in flight (its success is toasted; failures show in the dialog). */
  private trackPending = false;

  readonly loading = computed(() => this.tripResource().loading && !this.current());
  readonly error = computed(() => this.tripResource().error);
  readonly current = computed(() => {
    const trip = this.tripResource().data;

    return trip && trip.id === this.tripId() ? trip : null;
  });
  readonly revisions = computed(() =>
    [...(this.revisionsResource().data ?? [])].sort((a, b) => b.revision - a.revision),
  );
  readonly revisionsLoading = computed(() => this.revisionsResource().loading);
  readonly trackPoints = computed<VehicleMapPoint[]>(() => {
    const track = this.trackResource().data;

    if (!track || track.tripId !== this.tripId()) return [];

    return track.points.map((p) => vehicleMapPoint(p.lat, p.lon)).filter((p): p is VehicleMapPoint => p !== null);
  });
  readonly route = computed(() => {
    const trip = this.current();

    return trip ? vehicleTripRoute(trip) : [];
  });
  readonly markers = computed(() => {
    const trip = this.current();

    return trip ? vehicleTripMarkers(trip) : [];
  });
  readonly hasMap = computed(() => this.trackPoints().length > 1 || this.markers().length > 0);
  readonly missing = computed(() => this.fieldLabels(this.current()?.missingFields).join(', '));
  readonly billed = computed(() => Boolean(this.current()?.billedAt || this.current()?.invoiceId));
  readonly items = computed<FpcKeyValueItem[]>(() => {
    const t = this.current();

    if (!t) return [];

    const items: FpcKeyValueItem[] = [
      {
        key: 'vehicle',
        label: $localize`:@@featureVehiclesTripDetail-vehicle:Vehicle`,
        value: t.licensePlate ?? '-',
        mono: true,
      },
      { key: 'period', label: $localize`:@@featureVehiclesTripDetail-period:Time`, value: tripPeriodLabel(t) },
      {
        key: 'duration',
        label: $localize`:@@featureVehiclesTripDetail-duration:Duration`,
        value: formatDuration(t.durationMinutes),
      },
      {
        key: 'odometer',
        label: $localize`:@@featureVehiclesTripDetail-odometer:Odometer`,
        value: `${formatKm(t.startOdometerKm)} - ${formatKm(t.endOdometerKm)}`,
      },
      {
        key: 'distance',
        label: $localize`:@@featureVehiclesTripDetail-distance:Distance`,
        value: formatKm(t.distanceKm, 1),
        hint:
          t.trackDistanceKm !== null
            ? `${$localize`:@@featureVehiclesTripDetail-trackDistance:GPS track`}: ${formatKm(t.trackDistanceKm, 1)}`
            : null,
      },
      {
        key: 'driver',
        label: $localize`:@@featureVehiclesTripDetail-driver:Driver`,
        value: t.driverName ?? '-',
      },
    ];

    if (t.tripType !== 'private') {
      items.push(
        {
          key: 'start',
          label: $localize`:@@featureVehiclesTripDetail-start:Start address`,
          value: t.startAddress ?? '-',
        },
        ...(t.waypoints ?? []).map((w, i) => ({
          key: `waypoint${i}`,
          label: $localize`:@@featureVehiclesTripDetail-waypoint:Waypoint`,
          value: w.address ?? (w.lat !== null && w.lon !== null ? `${w.lat}, ${w.lon}` : '-'),
        })),
        {
          key: 'end',
          label: $localize`:@@featureVehiclesTripDetail-end:Destination`,
          value: t.endAddress ?? '-',
        },
        { key: 'route', label: $localize`:@@featureVehiclesTripDetail-route:Route`, value: t.route ?? '-' },
      );
    }

    if (t.tripType === 'business') {
      items.push(
        { key: 'purpose', label: $localize`:@@featureVehiclesTripDetail-purpose:Purpose`, value: t.purpose ?? '-' },
        {
          key: 'partner',
          label: $localize`:@@featureVehiclesTripDetail-partner:Business partner`,
          value: t.businessPartner ?? '-',
        },
        {
          key: 'project',
          label: $localize`:@@featureVehiclesTripDetail-project:Project`,
          value: t.projectName ?? '-',
          hint: t.projectId
            ? t.billable
              ? $localize`:@@featureVehiclesTripDetail-billable:Travel is billed`
              : $localize`:@@featureVehiclesTripDetail-notBillable:Travel is not billed`
            : null,
        },
      );
    }

    if (t.invoiceNumber || t.billedAt) {
      items.push({
        key: 'invoice',
        label: $localize`:@@featureVehiclesTripDetail-invoice:Invoice`,
        value: t.invoiceNumber ?? '-',
        mono: true,
        hint:
          t.billedAmountNet !== null
            ? formatBillingMoney(t.billedAmountNet)
            : t.billedAt
              ? this.dateTime(t.billedAt)
              : null,
      });
    }

    items.push(
      {
        key: 'source',
        label: $localize`:@@featureVehiclesTripDetail-source:Recorded by`,
        value: tripSourceLabel(t.source),
      },
      {
        key: 'sequence',
        label: $localize`:@@featureVehiclesTripDetail-sequence:Entry number`,
        value: String(t.sequence),
        mono: true,
      },
      {
        key: 'editable',
        label: $localize`:@@featureVehiclesTripDetail-editableUntil:Editable until`,
        value: this.dateTime(t.editableUntil),
      },
      { key: 'notes', label: $localize`:@@featureVehiclesTripDetail-notes:Notes`, value: t.notes ?? '-' },
    );

    return items;
  });

  constructor() {
    effect(() => {
      const id = this.tripId();

      if (this.open() && id) {
        untracked(() => {
          this.facade.load({ key: 'trip', id });
          this.facade.load({ key: 'tripRevisions', id });
          this.facade.load({ key: 'tripTrack', id });
        });
      }
    });

    effect(() => {
      const last = this.lastMutation();

      if (last?.kind === 'attachTrack' && this.trackPending) {
        this.trackPending = false;
        untracked(() => this.notify.success(vehicleMutationSuccessMessage(last.kind)));
      }
    });

    effect(() => {
      if (this.mutationError()) this.trackPending = false;
    });
  }

  revisionFields(revision: VehicleTripRevision): string {
    return this.fieldLabels(revision.changedFields).join(', ') || '-';
  }

  pickTrack(): void {
    this.trackInput()?.nativeElement.click();
  }

  onTrackSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    const trip = this.current();

    input.value = '';

    if (!file || !trip) return;

    this.facade.clearMutation();
    this.trackPending = true;
    this.facade.mutate({ kind: 'attachTrack', id: trip.id, file });
  }
}
