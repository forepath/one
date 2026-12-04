import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  AdminVehiclesService,
  type VehicleAccident,
  type VehiclePage,
  VehiclesFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { firstValueFrom } from 'rxjs';

import { formatBillingDateTime, formatBillingMoney } from '../billing-format';
import { DB_DL_DELETE, DB_DL_OPEN, dbCopyIdItem } from '../shared/data-list';
import { billingDownloadErrorMessage } from '../shared/download-error';
import { dbServerPaging } from '../shared/server-paging';

import { VehicleAccidentFormComponent } from './vehicle-accident-form.component';
import { VehicleBadgeRowComponent } from './vehicle-badge-row.component';
import { VehicleSelectComponent } from './vehicle-select.component';
import {
  accidentFaultLabel,
  accidentStatusLabel,
  accidentStatusState,
  emptyVehicleResource,
  saveVehicleBlob,
  VEHICLE_ACCIDENT_STATUSES,
  VEHICLES_ALL_TENANTS,
} from './vehicles-ui';

interface AccidentFilters {
  vehicleId: string | null;
  status: string;
  openOnly: boolean;
}

function emptyFilters(): AccidentFilters {
  return { vehicleId: null, status: '', openOnly: false };
}

/** The next step of the accident workflow (`null` when closed). */
function nextStatus(status: string): string | null {
  const index = VEHICLE_ACCIDENT_STATUSES.indexOf(status as (typeof VEHICLE_ACCIDENT_STATUSES)[number]);

  return index >= 0 && index < VEHICLE_ACCIDENT_STATUSES.length - 1 ? VEHICLE_ACCIDENT_STATUSES[index + 1] : null;
}

/**
 * Accidents of all vehicles or one vehicle: server paged, filters, report an accident, open the full report (parties,
 * witnesses, police, damage, insurance, photos), move it along the workflow, accident report PDF (spooled), delete.
 */
@Component({
  selector: 'framework-vehicle-accidents-list',
  standalone: true,
  imports: [
    VehicleBadgeRowComponent,
    CommonModule,
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcTableCellDirective,
    VehicleAccidentFormComponent,
    VehicleSelectComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  template: `
    @if (mutationError(); as error) {
      @if (!formOpen() && !confirmDeleteOpen()) {
        <fpc-alert [flush]="true" variant="danger" [message]="error" />
      }
    }
    @if (downloadError(); as error) {
      <fpc-alert [flush]="true" variant="danger" [message]="error" dismissible (closed)="downloadError.set(null)" />
    }
    <fpc-data-table
      class="flex-grow-1 min-h-0"
      [ariaLabel]="tableTitle"
      [columns]="columns()"
      [rows]="accidents().data?.items ?? []"
      [clientSort]="false"
      paging="server"
      [total]="accidents().data?.total ?? 0"
      [(page)]="paging.page"
      [(pageSize)]="paging.pageSize"
      [(query)]="paging.search"
      [searchPlaceholder]="searchPlaceholder"
      persistKey="decabill-vehicle-accidents"
      showFilterButton
      [(filtersOpen)]="filtersOpen"
      [filtersActive]="activeFilterCount()"
      (filtersApplied)="applyFilters()"
      (filtersCleared)="clearFilters()"
      [loading]="accidents().loading"
      refreshable
      (refresh)="paging.reload()"
      [error]="accidents().error"
      [rowMenu]="rowMenu"
      (rowAction)="onRowAction($event.row, $event.item.id)"
      (rowActivate)="openForm($event.id)"
      emptyIcon="cone-striped"
      data-testid="vehicle-accidents-table"
    >
      @if (!readOnly()) {
        <fpc-button
          fpcDataTableToolbar
          variant="primary"
          iconOnly
          [disabled]="mutating()"
          [title]="createLabel"
          [ariaLabel]="createLabel"
          (clicked)="openForm(null)"
          data-testid="vehicle-accidents-create"
        >
          <i class="bi bi-plus-lg" aria-hidden="true"></i>
        </fpc-button>
      }
      @if (!vehicleId()) {
        <fpc-form-field
          fpcDataTableFilters
          forId="vehicleAccidentsFilterVehicle"
          i18n-label="@@featureVehiclesTrip-vehicle"
          label="Vehicle"
        >
          <framework-vehicle-select
            inputId="vehicleAccidentsFilterVehicle"
            [(vehicleId)]="draft.vehicleId"
            [viewTenantId]="viewTenantId()"
          />
        </fpc-form-field>
      }
      <fpc-form-field
        fpcDataTableFilters
        forId="vehicleAccidentsFilterStatus"
        i18n-label="@@featureVehiclesAccident-status"
        label="Status"
      >
        <fpc-form-control
          controlType="select"
          controlId="vehicleAccidentsFilterStatus"
          name="vehicleAccidentsFilterStatus"
          [(ngModel)]="draft.status"
        >
          <option value="" i18n="@@featureVehiclesTrips-allStatuses">All statuses</option>
          @for (status of statuses; track status) {
            <option [value]="status">{{ statusLabel(status) }}</option>
          }
        </fpc-form-control>
      </fpc-form-field>
      <fpc-form-switch
        fpcDataTableFilters
        switchId="vehicleAccidentsFilterOpen"
        name="vehicleAccidentsFilterOpen"
        [(ngModel)]="draft.openOnly"
        i18n-label="@@featureVehiclesAccidents-openOnly"
        label="Open accidents only"
      />

      <ng-template fpcTableCell="flags" let-row>
        <framework-vehicle-badge-row>
          @if (row.injuries) {
            <fpc-badge tone="danger" icon="bandaid" size="sm">{{ injuriesLabel }}</fpc-badge>
          }
          @if (row.policeInvolved) {
            <fpc-badge tone="info" icon="shield" size="sm">{{ policeLabel }}</fpc-badge>
          }
          @if (!row.vehicleDrivable) {
            <fpc-badge tone="warning" icon="sign-stop" size="sm">{{ notDrivableLabel }}</fpc-badge>
          }
        </framework-vehicle-badge-row>
      </ng-template>

      <span fpcDataTableEmpty>
        <fpc-empty-state
          size="sm"
          icon="cone-striped"
          i18n-message="@@featureVehiclesAccidents-empty"
          message="No accidents recorded."
        />
      </span>
    </fpc-data-table>

    <framework-vehicle-accident-form
      [(open)]="formOpen"
      [accidentId]="formId()"
      [vehicleId]="vehicleId()"
      [readOnly]="readOnly()"
    />
    <fpc-confirm-dialog
      [(open)]="confirmDeleteOpen"
      i18n-title="@@featureVehiclesAccidents-deleteTitle"
      title="Delete accident?"
      [message]="mutationError() ?? deleteMessage"
      [confirmLabel]="deleteLabel"
      danger
      [busy]="mutating()"
      (confirmed)="runDelete()"
    />
  `,
})
export class VehicleAccidentsListComponent {
  readonly vehicleId = input<string | null>(null);
  /** Deep link (action center): opens this accident once. */
  readonly openAccidentId = input<string | null>(null);
  private openedFromLink: string | null = null;
  private readonly openFromLink = effect(() => {
    const id = this.openAccidentId();

    if (id && id !== this.openedFromLink) {
      this.openedFromLink = id;
      untracked(() => this.openForm(id));
    }
  });

  private readonly facade = inject(VehiclesFacade);
  private readonly service = inject(AdminVehiclesService);

  readonly tableTitle = $localize`:@@featureVehiclesAccidents-title:Accidents`;
  readonly searchPlaceholder = $localize`:@@featureVehiclesAccidents-search:Search number, location, driver or claim`;
  readonly createLabel = $localize`:@@featureVehiclesAccident-create:Report accident`;
  readonly reportLabel = $localize`:@@featureVehiclesAccident-report:Accident report (PDF)`;
  readonly injuriesLabel = $localize`:@@featureVehiclesAccident-injuriesBadge:Injuries`;
  readonly policeLabel = $localize`:@@featureVehiclesAccidents-policeBadge:Police`;
  readonly notDrivableLabel = $localize`:@@featureVehiclesAccidents-notDrivable:Not drivable`;
  readonly deleteLabel = DB_DL_DELETE;
  readonly deleteMessage = $localize`:@@featureVehiclesAccidents-deleteMessage:The accident report and its photos are deleted.`;
  readonly statuses = VEHICLE_ACCIDENT_STATUSES;
  readonly statusLabel = accidentStatusLabel;

  readonly viewTenantId = toSignal(this.facade.viewTenantId$, { initialValue: null as string | null });
  readonly readOnly = computed(() => this.viewTenantId() === VEHICLES_ALL_TENANTS);
  readonly accidents = toSignal(this.facade.accidents$, {
    initialValue: emptyVehicleResource<VehiclePage<VehicleAccident>>(),
  });
  readonly mutating = toSignal(this.facade.mutating$, { initialValue: false });
  readonly mutationError = toSignal(this.facade.mutationError$, { initialValue: null as string | null });
  private readonly lastMutation = toSignal(this.facade.lastMutation$, { initialValue: null });

  readonly filters = signal<AccidentFilters>(emptyFilters());
  draft: AccidentFilters = emptyFilters();
  readonly filtersOpen = signal(false);
  readonly activeFilterCount = computed(() => {
    const f = this.filters();

    return [f.vehicleId, f.status, f.openOnly].filter(Boolean).length;
  });

  readonly paging = dbServerPaging(
    (query) => {
      const f = untracked(this.filters);

      this.facade.load({
        key: 'accidents',
        params: {
          vehicleId: untracked(this.vehicleId) ?? f.vehicleId ?? undefined,
          accidentStatus: f.status || undefined,
          openOnly: f.openOnly || undefined,
          search: query.search,
          limit: query.pageSize,
          offset: (query.page - 1) * query.pageSize,
        },
      });
    },
    { filters: () => [this.vehicleId(), this.filters()] },
  );

  readonly columns = computed<FpcTableColumn<VehicleAccident>[]>(() => [
    {
      id: 'state',
      label: $localize`:@@featureVehiclesAccidents-colStatus:Status`,
      type: 'state',
      state: (row) => accidentStatusState(row.status),
    },
    {
      id: 'date',
      label: $localize`:@@featureVehiclesAccidents-colDate:Date`,
      value: (row) => formatBillingDateTime(row.occurredAt),
      required: true,
      sortable: false,
      priority: 1,
    },
    {
      id: 'number',
      label: $localize`:@@featureVehiclesAccidents-colNumber:Number`,
      value: (row) => row.accidentNumber,
      mono: true,
      sortable: false,
      priority: 2,
    },
    ...(this.vehicleId()
      ? []
      : [
          {
            id: 'vehicle',
            label: $localize`:@@featureVehiclesAccidents-colVehicle:Vehicle`,
            value: (row: VehicleAccident) => row.licensePlate ?? '-',
            mono: true,
            sortable: false,
            priority: 1 as const,
          },
        ]),
    {
      id: 'location',
      label: $localize`:@@featureVehiclesAccidents-colLocation:Location`,
      value: (row) => row.address ?? '-',
      sortable: false,
      priority: 2,
    },
    {
      id: 'driver',
      label: $localize`:@@featureVehiclesAccidents-colDriver:Driver`,
      value: (row) => row.driverName ?? '-',
      sortable: false,
      priority: 3,
    },
    {
      id: 'fault',
      label: $localize`:@@featureVehiclesAccidents-colFault:Fault`,
      value: (row) => accidentFaultLabel(row.fault),
      sortable: false,
      priority: 3,
    },
    {
      id: 'cost',
      label: $localize`:@@featureVehiclesAccidents-colCost:Own cost`,
      value: (row) =>
        row.netCost !== null
          ? formatBillingMoney(row.netCost, row.currency)
          : row.estimatedDamage !== null
            ? formatBillingMoney(row.estimatedDamage, row.currency)
            : '-',
      align: 'end',
      sortable: false,
      priority: 2,
    },
    {
      id: 'flags',
      label: $localize`:@@featureVehiclesAccidents-colFlags:Notes`,
      value: (row) =>
        [row.injuries ? this.injuriesLabel : null, row.policeInvolved ? this.policeLabel : null]
          .filter(Boolean)
          .join(', '),
      sortable: false,
      priority: 3,
    },
  ]);

  readonly rowMenu = (row: VehicleAccident): FpcMenuItem[] => {
    const items: FpcMenuItem[] = [
      { id: 'open', label: DB_DL_OPEN, icon: 'box-arrow-up-right' },
      { id: 'report', label: this.reportLabel, icon: 'file-earmark-pdf' },
    ];
    const next = nextStatus(row.status);

    if (!this.readOnly()) {
      if (next) {
        items.push({
          id: 'advance',
          label: `${$localize`:@@featureVehiclesAccidents-advance:Move to`} ${accidentStatusLabel(next)}`,
          icon: 'arrow-right-circle',
        });
      }

      items.push({ id: 'delete', label: DB_DL_DELETE, icon: 'trash', danger: true, dividerBefore: true });
    }

    items.push(dbCopyIdItem());

    return items;
  };

  readonly formOpen = signal(false);
  readonly formId = signal<string | null>(null);
  readonly confirmDeleteOpen = signal(false);
  readonly deleteTarget = signal<VehicleAccident | null>(null);
  readonly downloadError = signal<string | null>(null);

  constructor() {
    effect(() => {
      const last = this.lastMutation();

      if (last?.kind === 'deleteAccident') {
        untracked(() => {
          this.confirmDeleteOpen.set(false);
          this.deleteTarget.set(null);
        });
      }
    });
  }

  applyFilters(): void {
    this.filters.set({ ...this.draft });
    this.filtersOpen.set(false);
  }

  clearFilters(): void {
    this.draft = emptyFilters();
    this.filters.set(emptyFilters());
  }

  openForm(id: string | null): void {
    this.formId.set(id);
    this.formOpen.set(true);
  }

  onRowAction(row: VehicleAccident, action: string): void {
    if (action === 'open') this.openForm(row.id);
    else if (action === 'report') void this.downloadReport(row);
    else if (action === 'advance') {
      const next = nextStatus(row.status);

      if (next) {
        this.facade.clearMutation();
        this.facade.mutate({ kind: 'updateAccident', id: row.id, dto: { status: next } });
      }
    } else if (action === 'delete') {
      this.facade.clearMutation();
      this.deleteTarget.set(row);
      this.confirmDeleteOpen.set(true);
    }
  }

  runDelete(): void {
    const target = this.deleteTarget();

    if (target) this.facade.mutate({ kind: 'deleteAccident', id: target.id });
  }

  private async downloadReport(row: VehicleAccident): Promise<void> {
    this.downloadError.set(null);

    try {
      const blob = await firstValueFrom(this.service.downloadAccidentReport(row.id, this.viewTenantId() ?? undefined));

      saveVehicleBlob(blob, `accident-report-${row.accidentNumber}.pdf`);
    } catch (error) {
      this.downloadError.set(billingDownloadErrorMessage(error));
    }
  }
}
