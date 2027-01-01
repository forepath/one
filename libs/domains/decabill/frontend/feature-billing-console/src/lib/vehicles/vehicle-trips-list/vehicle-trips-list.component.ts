import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  type VehiclePage,
  type VehicleTrip,
  VehiclesFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { DB_DL_EDIT, DB_DL_OPEN, DB_DL_VOID, dbCopyIdItem } from '@forepath/decabill/frontend/ui-texts';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { MODAL_TRANSITION_MS } from '@forepath/shared/frontend/util-modal-flow';

import { dbServerPaging } from '../../shared/server-paging';
import { VehicleBadgeRowComponent } from '../vehicle-badge-row/vehicle-badge-row.component';
import { VehicleGpxImportComponent } from '../vehicle-gpx-import/vehicle-gpx-import.component';
import { VehicleSelectComponent } from '../vehicle-select/vehicle-select.component';
import { VehicleTripDetailComponent } from '../vehicle-trip-detail/vehicle-trip-detail.component';
import { VehicleTripFormComponent } from '../vehicle-trip-form/vehicle-trip-form.component';
import { VehicleVoidDialogComponent } from '../vehicle-void-dialog/vehicle-void-dialog.component';
import {
  emptyVehicleResource,
  formatKm,
  tripPeriodLabel,
  tripStatusLabel,
  tripStatusState,
  tripTypeBadge,
  tripTypeLabel,
  VEHICLE_TRIP_STATUSES,
  VEHICLE_TRIP_TYPES,
  vehicleMutationSuccessMessage,
  VEHICLES_ALL_TENANTS,
} from '../vehicles-ui';

interface TripFilters {
  vehicleId: string | null;
  tripType: string;
  tripStatus: string;
  from: string;
  to: string;
  unbilledOnly: boolean;
}

function emptyFilters(): TripFilters {
  return { vehicleId: null, tripType: '', tripStatus: '', from: '', to: '', unbilledOnly: false };
}

/**
 * Logbook (Fahrtenbuch) table: trips of all vehicles or of one vehicle (`vehicleId`), server paged, with filters,
 * create, GPX import, trip details (map, revisions), edit and void with reason. Trips are never deleted.
 */
@Component({
  selector: 'framework-vehicle-trips-list',
  standalone: true,
  imports: [
    VehicleBadgeRowComponent,
    CommonModule,
    FormsModule,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcTableCellDirective,
    VehicleGpxImportComponent,
    VehicleSelectComponent,
    VehicleTripDetailComponent,
    VehicleTripFormComponent,
    VehicleVoidDialogComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  templateUrl: './vehicle-trips-list.component.html',
})
export class VehicleTripsListComponent {
  /** Only the trips of this vehicle (vehicle detail page). */
  readonly vehicleId = input<string | null>(null);
  /** Deep links: pre-set vehicle / status filters (still changeable) and a fixed project filter. */
  readonly initialVehicleId = input<string | null>(null);
  readonly initialStatus = input<string | null>(null);
  readonly projectId = input<string | null>(null);
  /** Only this driver's entries (employee profile); new entries get the driver preset. */
  readonly driverUserId = input<string | null>(null);
  /** Display name stored with the driver of new entries. */
  readonly driverName = input<string | null>(null);

  private readonly facade = inject(VehiclesFacade);
  private readonly notify = inject(NotifyService);

  readonly tableTitle = $localize`:@@featureVehiclesTrips-title:Logbook`;
  readonly searchPlaceholder = $localize`:@@featureVehiclesTrips-search:Search address, purpose, partner or driver`;
  readonly createLabel = $localize`:@@featureVehiclesTrips-create:New trip`;
  readonly importLabel = $localize`:@@featureVehiclesTrips-import:Import GPX track`;
  readonly voidTitle = $localize`:@@featureVehiclesTrips-voidTitle:Void trip`;
  readonly voidMessage = $localize`:@@featureVehiclesTrips-voidMessage:The trip stays in the logbook, marked void with the reason.`;
  readonly gapLabel = $localize`:@@featureVehiclesTripDetail-gap:Odometer gap`;
  readonly lockedLabel = $localize`:@@featureVehiclesTripDetail-locked:Locked`;
  readonly billedLabel = $localize`:@@featureVehiclesTripDetail-billed:Billed`;
  readonly types = VEHICLE_TRIP_TYPES;
  readonly statuses = VEHICLE_TRIP_STATUSES;
  readonly typeLabel = tripTypeLabel;
  readonly statusLabel = tripStatusLabel;
  readonly typeBadge = tripTypeBadge;
  readonly km = formatKm;

  readonly viewTenantId = toSignal(this.facade.viewTenantId$, { initialValue: null as string | null });
  readonly readOnly = computed(() => this.viewTenantId() === VEHICLES_ALL_TENANTS);
  readonly trips = toSignal(this.facade.trips$, { initialValue: emptyVehicleResource<VehiclePage<VehicleTrip>>() });
  readonly mutating = toSignal(this.facade.mutating$, { initialValue: false });
  readonly mutationError = toSignal(this.facade.mutationError$, { initialValue: null as string | null });
  private readonly lastMutation = toSignal(this.facade.lastMutation$, { initialValue: null });

  // ---- Filters ----

  readonly filters = signal<TripFilters>(emptyFilters());
  private readonly seedFilters = effect(() => {
    const vehicleId = this.initialVehicleId();
    const status = this.initialStatus();

    if (vehicleId || status) {
      untracked(() =>
        this.filters.update((f) => ({ ...f, vehicleId: vehicleId ?? f.vehicleId, tripStatus: status ?? f.tripStatus })),
      );
    }
  });
  draft: TripFilters = emptyFilters();
  readonly filtersOpen = signal(false);
  readonly activeFilterCount = computed(() => {
    const f = this.filters();

    return [f.vehicleId, f.tripType, f.tripStatus, f.from || f.to, f.unbilledOnly].filter(Boolean).length;
  });

  readonly paging = dbServerPaging(
    (query) => {
      const f = untracked(this.filters);

      this.facade.load({
        key: 'trips',
        params: {
          vehicleId: untracked(this.vehicleId) ?? f.vehicleId ?? undefined,
          projectId: untracked(this.projectId) ?? undefined,
          driverUserId: untracked(this.driverUserId) ?? undefined,
          tripType: f.tripType || undefined,
          tripStatus: f.tripStatus || undefined,
          from: f.from || undefined,
          to: f.to || undefined,
          unbilledOnly: f.unbilledOnly || undefined,
          search: query.search,
          limit: query.pageSize,
          offset: (query.page - 1) * query.pageSize,
        },
      });
    },
    { filters: () => [this.vehicleId(), this.projectId(), this.driverUserId(), this.filters()] },
  );

  readonly columns = computed<FpcTableColumn<VehicleTrip>[]>(() => [
    {
      id: 'state',
      label: $localize`:@@featureVehiclesTrips-colStatus:Status`,
      type: 'state',
      state: (row) => tripStatusState(row.status),
    },
    {
      id: 'time',
      label: $localize`:@@featureVehiclesTrips-colTime:Time`,
      value: (row) => tripPeriodLabel(row),
      required: true,
      sortable: false,
      priority: 1,
    },
    ...(this.vehicleId()
      ? []
      : [
          {
            id: 'vehicle',
            label: $localize`:@@featureVehiclesTrips-colVehicle:Vehicle`,
            value: (row: VehicleTrip) => row.licensePlate ?? '-',
            mono: true,
            sortable: false,
            priority: 1 as const,
          },
        ]),
    {
      id: 'type',
      label: $localize`:@@featureVehiclesTrips-colType:Type`,
      value: (row) => tripTypeLabel(row.tripType),
      sortable: false,
      priority: 2,
    },
    {
      id: 'distance',
      label: $localize`:@@featureVehiclesTrips-colDistance:Distance`,
      value: (row) => formatKm(row.distanceKm, 1),
      align: 'end',
      sortable: false,
      priority: 1,
    },
    {
      id: 'route',
      label: $localize`:@@featureVehiclesTrips-colRoute:Route`,
      value: (row) => this.routeLabel(row),
      sortable: false,
      priority: 2,
    },
    {
      id: 'purpose',
      label: $localize`:@@featureVehiclesTrips-colPurpose:Purpose / partner`,
      value: (row) => [row.purpose, row.businessPartner].filter(Boolean).join(', ') || '-',
      sortable: false,
      priority: 2,
    },
    {
      id: 'driver',
      label: $localize`:@@featureVehiclesTrips-colDriver:Driver`,
      value: (row) => row.driverName ?? '-',
      sortable: false,
      priority: 3,
    },
    {
      id: 'project',
      label: $localize`:@@featureVehiclesTrips-colProject:Project`,
      value: (row) => row.projectName ?? '-',
      sortable: false,
      priority: 3,
    },
    {
      id: 'odometer',
      label: $localize`:@@featureVehiclesTrips-colOdometer:Odometer`,
      value: (row) => `${formatKm(row.startOdometerKm)} - ${formatKm(row.endOdometerKm)}`,
      align: 'end',
      sortable: false,
      priority: 3,
      hidden: true,
    },
    {
      id: 'flags',
      label: $localize`:@@featureVehiclesTrips-colFlags:Notes`,
      value: (row) => this.flagsText(row),
      sortable: false,
      priority: 2,
    },
  ]);

  readonly rowMenu = (row: VehicleTrip): FpcMenuItem[] => {
    const items: FpcMenuItem[] = [{ id: 'open', label: DB_DL_OPEN, icon: 'box-arrow-up-right' }];

    if (!this.readOnly() && !row.voidedAt) {
      items.push(
        { id: 'edit', label: DB_DL_EDIT, icon: 'pencil' },
        { id: 'void', label: DB_DL_VOID, icon: 'slash-circle', danger: true, dividerBefore: true },
      );
    }

    items.push(dbCopyIdItem());

    return items;
  };

  // ---- Dialogs ----

  readonly formOpen = signal(false);
  readonly formTrip = signal<VehicleTrip | null>(null);
  readonly detailOpen = signal(false);
  readonly detailId = signal<string | null>(null);
  readonly importOpen = signal(false);
  readonly voidOpen = signal(false);
  readonly voidTarget = signal<VehicleTrip | null>(null);

  constructor() {
    effect(() => {
      const last = this.lastMutation();

      if (last?.kind === 'voidTrip') {
        untracked(() => {
          if (this.voidOpen()) this.notify.success(vehicleMutationSuccessMessage(last.kind));

          this.voidOpen.set(false);
          this.voidTarget.set(null);
        });
      }
    });
  }

  routeLabel(row: VehicleTrip): string {
    if (row.tripType === 'private') return '-';

    const parts = [row.startAddress, row.endAddress].filter(Boolean);

    return parts.length ? parts.join(' - ') : '-';
  }

  flagsText(row: VehicleTrip): string {
    return [
      row.odometerGapKm ? this.gapLabel : null,
      row.locked ? this.lockedLabel : null,
      row.billedAt || row.invoiceId ? this.billedLabel : null,
    ]
      .filter(Boolean)
      .join(', ');
  }

  applyFilters(): void {
    this.filters.set({ ...this.draft });
    this.filtersOpen.set(false);
  }

  clearFilters(): void {
    this.draft = emptyFilters();
    this.filters.set(emptyFilters());
  }

  openCreate(): void {
    this.formTrip.set(null);
    this.formOpen.set(true);
  }

  openDetail(row: VehicleTrip): void {
    this.detailId.set(row.id);
    this.detailOpen.set(true);
  }

  onRowAction(row: VehicleTrip, action: string): void {
    if (action === 'open') this.openDetail(row);
    else if (action === 'edit') this.openEdit(row);
    else if (action === 'void') this.openVoid(row);
  }

  openEdit(row: VehicleTrip): void {
    this.formTrip.set(row);
    this.formOpen.set(true);
  }

  openVoid(row: VehicleTrip): void {
    this.facade.clearMutation();
    this.voidTarget.set(row);
    this.voidOpen.set(true);
  }

  /** From the detail dialog: close it first so the dialogs never stack. */
  editFromDetail(trip: VehicleTrip): void {
    this.detailOpen.set(false);
    setTimeout(() => this.openEdit(trip), MODAL_TRANSITION_MS);
  }

  voidFromDetail(trip: VehicleTrip): void {
    this.detailOpen.set(false);
    setTimeout(() => this.openVoid(trip), MODAL_TRANSITION_MS);
  }

  runVoid(reason: string): void {
    const target = this.voidTarget();

    if (target) this.facade.mutate({ kind: 'voidTrip', id: target.id, reason });
  }
}
