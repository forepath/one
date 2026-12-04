import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  type VehicleDriver,
  type VehicleLicenceCheck,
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
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import { formatBillingDate } from '../billing-format';
import { BILLING_MODAL_TRANSITION_MS } from '../billing-modal';
import { DB_DL_DELETE, DB_DL_HISTORY } from '../shared/data-list';
import { dbServerPaging } from '../shared/server-paging';

import { VehicleLicenceCheckFormComponent } from './vehicle-licence-check-form.component';
import {
  driverCheckState,
  emptyVehicleResource,
  licenceMethodLabel,
  licenceResultBadge,
  VEHICLES_ALL_TENANTS,
} from './vehicles-ui';

/**
 * Drivers (users and named drivers of the logbook) with the state of their driving licence checks; record a check,
 * see and delete the check history of a driver.
 */
@Component({
  selector: 'framework-vehicle-drivers-list',
  standalone: true,
  imports: [
    CommonModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcTableCellDirective,
    VehicleLicenceCheckFormComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  template: `
    @if (mutationError(); as error) {
      @if (!formOpen() && !historyOpen() && !confirmDeleteOpen()) {
        <fpc-alert [flush]="true" variant="danger" [message]="error" />
      }
    }
    <fpc-data-table
      class="flex-grow-1 min-h-0"
      [ariaLabel]="tableTitle"
      [columns]="columns"
      [rows]="drivers().data?.items ?? []"
      [rowId]="driverId"
      [clientSort]="false"
      paging="server"
      [total]="drivers().data?.total ?? 0"
      [(page)]="paging.page"
      [(pageSize)]="paging.pageSize"
      [(query)]="paging.search"
      [searchPlaceholder]="searchPlaceholder"
      persistKey="decabill-vehicle-drivers"
      [loading]="drivers().loading"
      refreshable
      (refresh)="paging.reload()"
      [error]="drivers().error"
      [rowMenu]="rowMenu"
      (rowAction)="onRowAction($event.row, $event.item.id)"
      (rowActivate)="openHistory($event)"
      emptyIcon="person-vcard"
      data-testid="vehicle-drivers-table"
    >
      @if (!readOnly()) {
        <fpc-button
          fpcDataTableToolbar
          variant="primary"
          iconOnly
          [disabled]="mutating()"
          [title]="recordLabel"
          [ariaLabel]="recordLabel"
          (clicked)="openForm(null)"
          data-testid="vehicle-drivers-record"
        >
          <i class="bi bi-plus-lg" aria-hidden="true"></i>
        </fpc-button>
      }
      <span fpcDataTableEmpty>
        <fpc-empty-state
          size="sm"
          icon="person-vcard"
          i18n-message="@@featureVehiclesDrivers-empty"
          message="No drivers yet. Drivers appear with their first trip or licence check."
        />
      </span>
    </fpc-data-table>

    <framework-vehicle-licence-check-form [(open)]="formOpen" [driver]="formDriver()" />

    <fpc-modal
      [(open)]="historyOpen"
      [title]="historyDriver()?.driverName ?? ''"
      size="lg"
      data-testid="vehicle-driver-history"
    >
      <fpc-data-table
        [ariaLabel]="historyTitle"
        [columns]="checkColumns"
        [rows]="checks().data?.items ?? []"
        [clientSort]="false"
        paging="server"
        [total]="checks().data?.total ?? 0"
        [(page)]="historyPaging.page"
        [(pageSize)]="historyPaging.pageSize"
        [(query)]="historyPaging.search"
        [searchPlaceholder]="historySearchPlaceholder"
        [loading]="checks().loading"
        [error]="checks().error"
        [rowMenu]="checkMenu"
        (rowAction)="onCheckAction($event.row, $event.item.id)"
        emptyIcon="person-vcard"
        data-testid="vehicle-driver-history-table"
      >
        <ng-template fpcTableCell="result" let-row>
          @if (resultBadge(row.result); as badge) {
            <fpc-badge [tone]="badge.tone" size="sm">{{ badge.label }}</fpc-badge>
          }
        </ng-template>
        <span fpcDataTableEmpty>
          <fpc-empty-state size="sm" icon="person-vcard" [message]="noChecksLabel" />
        </span>
      </fpc-data-table>
      @if (!readOnly()) {
        <div *fpcModalFooter class="d-flex justify-content-end gap-2">
          <fpc-button variant="primary" (clicked)="recordFromHistory()" data-testid="vehicle-driver-record-check">
            <i class="bi bi-plus-lg me-1" aria-hidden="true"></i>{{ recordLabel }}
          </fpc-button>
        </div>
      }
    </fpc-modal>

    <fpc-confirm-dialog
      [(open)]="confirmDeleteOpen"
      i18n-title="@@featureVehiclesDrivers-deleteTitle"
      title="Delete licence check?"
      [message]="mutationError()"
      [confirmLabel]="deleteLabel"
      danger
      [busy]="mutating()"
      (confirmed)="runDelete()"
      (cancelled)="restoreHistory()"
    />
  `,
})
export class VehicleDriversListComponent {
  private readonly facade = inject(VehiclesFacade);

  readonly tableTitle = $localize`:@@featureVehiclesDrivers-title:Drivers`;
  readonly searchPlaceholder = $localize`:@@featureVehiclesDrivers-search:Search driver`;
  readonly recordLabel = $localize`:@@featureVehiclesDrivers-recordCheck:Record licence check`;
  readonly noChecksLabel = $localize`:@@featureVehiclesDrivers-noChecks:No licence checks recorded yet.`;
  readonly deleteLabel = DB_DL_DELETE;
  readonly resultBadge = licenceResultBadge;
  readonly methodLabel = licenceMethodLabel;
  readonly date = (value: string | null | undefined) => formatBillingDate(value ?? null);
  /** Driver keys are unique per tenant (the "all tenants" view lists several tenants). */
  readonly driverId = (row: VehicleDriver) => `${row.tenantId}:${row.driverKey}`;

  readonly viewTenantId = toSignal(this.facade.viewTenantId$, { initialValue: null as string | null });
  readonly readOnly = computed(() => this.viewTenantId() === VEHICLES_ALL_TENANTS);
  readonly drivers = toSignal(this.facade.drivers$, {
    initialValue: emptyVehicleResource<VehiclePage<VehicleDriver>>(),
  });
  readonly checks = toSignal(this.facade.licenceChecks$, {
    initialValue: emptyVehicleResource<VehiclePage<VehicleLicenceCheck>>(),
  });
  readonly mutating = toSignal(this.facade.mutating$, { initialValue: false });
  readonly mutationError = toSignal(this.facade.mutationError$, { initialValue: null as string | null });
  private readonly lastMutation = toSignal(this.facade.lastMutation$, { initialValue: null });

  /** Drivers, server paged and sorted by check state (invalid, overdue, due, never checked, ok). */
  readonly paging = dbServerPaging((query) =>
    this.facade.load({
      key: 'drivers',
      params: { search: query.search, limit: query.pageSize, offset: (query.page - 1) * query.pageSize },
    }),
  );

  /** Check history of the open driver (nested table: no URL sync). */
  readonly historyPaging = dbServerPaging(
    (query) => {
      const driver = untracked(this.historyDriver);

      if (!driver) return;

      this.facade.load({
        key: 'licenceChecks',
        params: {
          driverKey: driver.driverKey,
          search: query.search,
          limit: query.pageSize,
          offset: (query.page - 1) * query.pageSize,
        },
      });
    },
    { filters: () => [this.historyDriver()?.driverKey ?? null] },
  );

  readonly historyTitle = $localize`:@@featureVehiclesDrivers-historyTitle:Licence check history`;
  readonly historySearchPlaceholder = $localize`:@@featureVehiclesDrivers-historySearch:Search licence classes or number`;

  readonly checkColumns: FpcTableColumn<VehicleLicenceCheck>[] = [
    {
      id: 'checkedOn',
      label: $localize`:@@featureVehiclesDrivers-checkedOn:Checked on`,
      value: (row) => formatBillingDate(row.checkedOn),
      required: true,
      sortable: false,
      priority: 1,
    },
    { id: 'result', label: $localize`:@@featureVehiclesDrivers-result:Result`, sortable: false, priority: 1 },
    {
      id: 'method',
      label: $localize`:@@featureVehiclesDrivers-method:Method`,
      value: (row) => licenceMethodLabel(row.method),
      sortable: false,
      priority: 2,
    },
    {
      id: 'classes',
      label: $localize`:@@featureVehiclesDrivers-classes:Licence classes`,
      value: (row) => row.licenceClasses ?? '-',
      sortable: false,
      priority: 2,
    },
    {
      id: 'next',
      label: $localize`:@@featureVehiclesDrivers-nextCheck:Next check due`,
      value: (row) => formatBillingDate(row.nextCheckDue),
      sortable: false,
      priority: 1,
    },
  ];

  readonly checkMenu = (): FpcMenuItem[] =>
    this.readOnly() ? [] : [{ id: 'delete', label: DB_DL_DELETE, icon: 'trash', danger: true }];

  readonly columns: FpcTableColumn<VehicleDriver>[] = [
    {
      id: 'state',
      label: $localize`:@@featureVehiclesDrivers-colState:Licence check`,
      type: 'state',
      state: (row) => driverCheckState(row.checkState),
    },
    {
      id: 'name',
      label: $localize`:@@featureVehiclesDrivers-colName:Driver`,
      value: (row) => row.driverName,
      required: true,
      sortable: false,
      priority: 1,
    },
    {
      id: 'last',
      label: $localize`:@@featureVehiclesDrivers-colLast:Last check`,
      value: (row) => formatBillingDate(row.lastCheckedOn),
      sortable: false,
      priority: 1,
    },
    {
      id: 'next',
      label: $localize`:@@featureVehiclesDrivers-colNext:Next check due`,
      value: (row) => formatBillingDate(row.nextCheckDue),
      sortable: false,
      priority: 1,
    },
    {
      id: 'classes',
      label: $localize`:@@featureVehiclesDrivers-colClasses:Licence classes`,
      value: (row) => row.licenceClasses ?? '-',
      sortable: false,
      priority: 2,
    },
    {
      id: 'expires',
      label: $localize`:@@featureVehiclesDrivers-colExpires:Licence valid until`,
      value: (row) => formatBillingDate(row.licenceExpiresOn),
      sortable: false,
      priority: 3,
    },
    {
      id: 'trips',
      label: $localize`:@@featureVehiclesDrivers-colTrips:Trips`,
      value: (row) => String(row.tripCount),
      align: 'end',
      sortable: false,
      priority: 3,
    },
  ];

  readonly rowMenu = (): FpcMenuItem[] =>
    this.readOnly()
      ? [{ id: 'history', label: DB_DL_HISTORY, icon: 'clock-history' }]
      : [
          { id: 'check', label: this.recordLabel, icon: 'clipboard-check' },
          { id: 'history', label: DB_DL_HISTORY, icon: 'clock-history' },
        ];

  readonly formOpen = signal(false);
  readonly formDriver = signal<VehicleDriver | null>(null);
  readonly historyOpen = signal(false);
  readonly historyDriver = signal<VehicleDriver | null>(null);
  readonly confirmDeleteOpen = signal(false);
  readonly deleteTarget = signal<VehicleLicenceCheck | null>(null);

  constructor() {
    effect(() => {
      const last = this.lastMutation();

      if (last?.kind === 'deleteLicenceCheck') {
        untracked(() => {
          this.confirmDeleteOpen.set(false);
          this.deleteTarget.set(null);
          this.restoreHistory();
        });
      }
    });
  }

  openForm(driver: VehicleDriver | null): void {
    this.formDriver.set(driver);
    this.formOpen.set(true);
  }

  openHistory(driver: VehicleDriver): void {
    this.historyDriver.set(driver);
    this.historyPaging.page.set(1);
    this.historyOpen.set(true);
  }

  onRowAction(row: VehicleDriver, action: string): void {
    if (action === 'check') this.openForm(row);
    else if (action === 'history') this.openHistory(row);
  }

  recordFromHistory(): void {
    const driver = this.historyDriver();

    this.historyOpen.set(false);
    setTimeout(() => this.openForm(driver), BILLING_MODAL_TRANSITION_MS);
  }

  onCheckAction(row: VehicleLicenceCheck, action: string): void {
    if (action === 'delete') this.askDelete(row);
  }

  askDelete(check: VehicleLicenceCheck): void {
    this.facade.clearMutation();
    this.deleteTarget.set(check);
    this.historyOpen.set(false);
    setTimeout(() => this.confirmDeleteOpen.set(true), BILLING_MODAL_TRANSITION_MS);
  }

  runDelete(): void {
    const target = this.deleteTarget();

    if (target) this.facade.mutate({ kind: 'deleteLicenceCheck', id: target.id });
  }

  /** Back to the history after the delete dialog closed. */
  restoreHistory(): void {
    if (this.historyDriver()) setTimeout(() => this.historyOpen.set(true), BILLING_MODAL_TRANSITION_MS);
  }
}
