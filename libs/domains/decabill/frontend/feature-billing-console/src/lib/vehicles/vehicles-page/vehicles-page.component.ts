import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  BillingCapabilitiesFacade,
  billingTenantDisplayName,
  type Vehicle,
  type VehiclePage,
  VehiclesFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { DB_DL_DELETE, DB_DL_EDIT, DB_DL_OPEN, dbCopyIdItem } from '@forepath/decabill/frontend/ui-texts';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcPageHeaderComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import { dbServerPaging } from '../../shared/server-paging';
import { VehicleBadgeRowComponent } from '../vehicle-badge-row/vehicle-badge-row.component';
import { VehicleFormComponent } from '../vehicle-form/vehicle-form.component';
import { resetVehicleOptionsCache } from '../vehicle-select/vehicle-select.component';
import { VehiclesNavComponent } from '../vehicles-nav/vehicles-nav.component';
import { VehiclesSummaryComponent } from '../vehicles-summary/vehicles-summary.component';
import { VehiclesTenantSwitchComponent } from '../vehicles-tenant-switch/vehicles-tenant-switch.component';
import {
  emptyVehicleResource,
  formatKm,
  VEHICLE_STATUSES,
  VEHICLE_TYPES,
  vehicleFuelTypeLabel,
  vehicleMutationSuccessMessage,
  vehicleOwnershipLabel,
  VEHICLES_ALL_TENANTS,
  vehicleStatusBadge,
  vehicleStatusLabel,
  vehicleTypeIcon,
  vehicleTypeLabel,
} from '../vehicles-ui';

/**
 * Fleet overview: the tenant's vehicles (server paged) with status, odometer, driver, cost center and what needs
 * attention (maintenance due / overdue, open accidents, incomplete trips); create, edit and delete vehicles.
 */
@Component({
  selector: 'framework-vehicles-page',
  standalone: true,
  imports: [
    VehicleBadgeRowComponent,
    CommonModule,
    FormsModule,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcPageHeaderComponent,
    FpcTableCellDirective,
    VehicleFormComponent,
    VehiclesNavComponent,
    VehiclesSummaryComponent,
    VehiclesTenantSwitchComponent,
  ],
  templateUrl: './vehicles-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './vehicles-page.component.scss',
})
export class VehiclesPageComponent implements OnInit {
  private readonly facade = inject(VehiclesFacade);
  private readonly notify = inject(NotifyService);
  private readonly capabilities = inject(BillingCapabilitiesFacade);
  private readonly router = inject(Router);

  readonly pageTitle = $localize`:@@featureVehicles-title:Fleet`;
  readonly tableTitle = $localize`:@@featureVehicles-tableTitle:Vehicles`;
  readonly searchPlaceholder = $localize`:@@featureVehicles-search:Search plate, number, VIN, make or model`;
  readonly createLabel = $localize`:@@featureVehicles-create:New vehicle`;
  readonly deleteLabel = DB_DL_DELETE;
  readonly deleteMessage = $localize`:@@featureVehicles-deleteMessage:Only vehicles without trips, fuel entries and accidents can be deleted; set others to disposed.`;
  readonly maintenanceDueLabel = $localize`:@@featureVehicles-flagMaintenanceDue:Maintenance due`;
  readonly maintenanceOverdueLabel = $localize`:@@featureVehicles-flagMaintenanceOverdue:Maintenance overdue`;
  readonly openAccidentsLabel = $localize`:@@featureVehicles-flagOpenAccidents:Open accident`;
  readonly incompleteTripsLabel = $localize`:@@featureVehicles-flagIncompleteTrips:Incomplete trips`;
  readonly statuses = VEHICLE_STATUSES;
  readonly types = VEHICLE_TYPES;
  readonly statusLabel = vehicleStatusLabel;
  readonly typeLabel = vehicleTypeLabel;
  readonly typeIcon = vehicleTypeIcon;

  readonly viewTenantId = toSignal(this.facade.viewTenantId$, { initialValue: null as string | null });
  readonly aggregate = computed(() => this.viewTenantId() === VEHICLES_ALL_TENANTS);
  readonly list = toSignal(this.facade.list$, { initialValue: emptyVehicleResource<VehiclePage<Vehicle>>() });
  readonly mutating = toSignal(this.facade.mutating$, { initialValue: false });
  readonly mutationError = toSignal(this.facade.mutationError$, { initialValue: null as string | null });
  private readonly lastMutation = toSignal(this.facade.lastMutation$, { initialValue: null });

  readonly status = signal('');
  readonly type = signal('');
  statusDraft = '';
  typeDraft = '';
  readonly filtersOpen = signal(false);

  readonly paging = dbServerPaging(
    (query) =>
      this.facade.load({
        key: 'list',
        params: {
          status: untracked(this.status) || undefined,
          type: untracked(this.type) || undefined,
          search: query.search,
          limit: query.pageSize,
          offset: (query.page - 1) * query.pageSize,
        },
      }),
    { filters: () => [this.status(), this.type()], url: '' },
  );

  readonly columns: FpcTableColumn<Vehicle>[] = [
    {
      id: 'state',
      label: $localize`:@@featureVehicles-colStatus:Status`,
      type: 'state',
      state: (row) => vehicleStatusBadge(row.status),
    },
    {
      id: 'vehicle',
      label: $localize`:@@featureVehicles-colVehicle:Vehicle`,
      value: (row) => row.licensePlate,
      required: true,
      sortable: false,
      priority: 1,
    },
    {
      id: 'type',
      label: $localize`:@@featureVehicles-colType:Type`,
      value: (row) => vehicleTypeLabel(row.type),
      sortable: false,
      priority: 3,
    },
    {
      id: 'fuel',
      label: $localize`:@@featureVehicles-colFuel:Fuel / drive`,
      value: (row) => vehicleFuelTypeLabel(row.fuelType),
      sortable: false,
      priority: 3,
    },
    {
      id: 'odometer',
      label: $localize`:@@featureVehicles-colOdometer:Odometer`,
      value: (row) => formatKm(row.odometerKm),
      align: 'end',
      sortable: false,
      priority: 1,
    },
    {
      id: 'driver',
      label: $localize`:@@featureVehicles-colDriver:Default driver`,
      value: (row) => row.defaultDriverName ?? '-',
      sortable: false,
      priority: 2,
    },
    {
      id: 'costCenter',
      label: $localize`:@@featureVehicles-colCostCenter:Cost center`,
      value: (row) => row.costCenterNumber ?? '-',
      mono: true,
      sortable: false,
      priority: 3,
    },
    {
      id: 'ownership',
      label: $localize`:@@featureVehicles-colOwnership:Ownership`,
      value: (row) => vehicleOwnershipLabel(row.ownership),
      sortable: false,
      priority: 3,
      hidden: true,
    },
    {
      id: 'attention',
      label: $localize`:@@featureVehicles-colAttention:Attention`,
      value: (row) => this.attentionText(row),
      sortable: false,
      priority: 2,
    },
    {
      id: 'tenant',
      label: $localize`:@@featureVehicles-colTenant:Tenant`,
      value: (row) => billingTenantDisplayName(row.tenantId),
      sortable: false,
      priority: 3,
      hidden: true,
    },
  ];

  readonly rowMenu = (_row: Vehicle): FpcMenuItem[] =>
    this.aggregate()
      ? [{ id: 'open', label: DB_DL_OPEN, icon: 'box-arrow-up-right' }, dbCopyIdItem()]
      : [
          { id: 'open', label: DB_DL_OPEN, icon: 'box-arrow-up-right' },
          { id: 'edit', label: DB_DL_EDIT, icon: 'pencil' },
          { id: 'delete', label: DB_DL_DELETE, icon: 'trash', danger: true, dividerBefore: true },
          dbCopyIdItem(),
        ];

  readonly formOpen = signal(false);
  readonly formVehicle = signal<Vehicle | null>(null);
  readonly confirmDeleteOpen = signal(false);
  readonly deleteTarget = signal<Vehicle | null>(null);

  constructor() {
    effect(() => {
      const last = this.lastMutation();

      if (last?.kind === 'deleteVehicle') {
        untracked(() => {
          if (this.confirmDeleteOpen()) this.notify.success(vehicleMutationSuccessMessage(last.kind));

          this.confirmDeleteOpen.set(false);
          this.deleteTarget.set(null);
          resetVehicleOptionsCache();
        });
      }
    });
  }

  ngOnInit(): void {
    this.capabilities.loadCapabilities();
    this.facade.clearMutation();
  }

  attentionText(row: Vehicle): string {
    return [
      row.overdueMaintenanceCount > 0 ? this.maintenanceOverdueLabel : null,
      row.dueMaintenanceCount > 0 ? this.maintenanceDueLabel : null,
      row.openAccidentCount > 0 ? this.openAccidentsLabel : null,
      row.incompleteTripCount > 0 ? this.incompleteTripsLabel : null,
    ]
      .filter(Boolean)
      .join(', ');
  }

  modelLabel(row: Vehicle): string {
    return [row.make, row.model].filter(Boolean).join(' ');
  }

  applyFilters(): void {
    this.status.set(this.statusDraft);
    this.type.set(this.typeDraft);
    this.filtersOpen.set(false);
  }

  clearFilters(): void {
    this.statusDraft = '';
    this.typeDraft = '';
    this.status.set('');
    this.type.set('');
  }

  open(row: Vehicle): void {
    void this.router.navigate(['/administration/vehicles', row.id]);
  }

  openForm(row: Vehicle | null = null): void {
    this.formVehicle.set(row);
    this.formOpen.set(true);
  }

  onRowAction(row: Vehicle, action: string): void {
    if (action === 'open') this.open(row);
    else if (action === 'edit') this.openForm(row);
    else if (action === 'delete') {
      this.facade.clearMutation();
      this.deleteTarget.set(row);
      this.confirmDeleteOpen.set(true);
    }
  }

  runDelete(): void {
    const target = this.deleteTarget();

    if (target) this.facade.mutate({ kind: 'deleteVehicle', id: target.id });
  }
}
