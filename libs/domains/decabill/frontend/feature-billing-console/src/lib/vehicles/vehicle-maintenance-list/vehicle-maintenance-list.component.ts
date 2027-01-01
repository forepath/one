import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  type VehicleMaintenanceItem,
  type VehicleMaintenanceRecord,
  type VehiclePage,
  VehiclesFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDate, formatBillingMoney } from '@forepath/decabill/frontend/ui-billing-format';
import { DB_DL_DELETE, DB_DL_EDIT, DB_DL_OPEN, dbCopyIdItem } from '@forepath/decabill/frontend/ui-texts';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormSwitchComponent,
  FpcSummaryBarComponent,
  FpcSummaryCardComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import { dbServerPaging } from '../../shared/server-paging';
import { VehicleMaintenanceItemFormComponent } from '../vehicle-maintenance-item-form/vehicle-maintenance-item-form.component';
import { VehicleMaintenanceRecordFormComponent } from '../vehicle-maintenance-record-form/vehicle-maintenance-record-form.component';
import {
  dueStateState,
  emptyVehicleResource,
  formatKm,
  maintenanceKindLabel,
  maintenanceResultBadge,
  vehicleMutationSuccessMessage,
  VEHICLES_ALL_TENANTS,
} from '../vehicles-ui';

type MaintenanceView = 'schedule' | 'history';

/**
 * Maintenance of all vehicles or one vehicle: the schedule (inspections, services … with due state, remaining days /
 * km and "Mark done") and the history of performed maintenance (workshop, result, cost, reports). The view switch
 * sits in the table toolbar.
 */
@Component({
  selector: 'framework-vehicle-maintenance-list',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormSwitchComponent,
    FpcSummaryBarComponent,
    FpcSummaryCardComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
    FpcTableCellDirective,
    VehicleMaintenanceItemFormComponent,
    VehicleMaintenanceRecordFormComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  templateUrl: './vehicle-maintenance-list.component.html',
})
export class VehicleMaintenanceListComponent {
  readonly vehicleId = input<string | null>(null);

  private readonly facade = inject(VehiclesFacade);
  private readonly notify = inject(NotifyService);

  readonly scheduleTitle = $localize`:@@featureVehiclesMaintenance-schedule:Schedule`;
  readonly historyTitle = $localize`:@@featureVehiclesMaintenance-history:History`;
  readonly searchPlaceholder = $localize`:@@featureVehiclesMaintenance-search:Search vehicle or title`;
  readonly createItemLabel = $localize`:@@featureVehiclesMaintenance-createItem:New maintenance item`;
  readonly createRecordLabel = $localize`:@@featureVehiclesMaintenance-createRecord:Record maintenance`;
  readonly markDoneLabel = $localize`:@@featureVehiclesMaintenance-markDone:Mark done`;
  readonly inactiveLabel = $localize`:@@featureVehiclesMaintenance-inactive:Inactive`;
  readonly deleteLabel = DB_DL_DELETE;
  readonly deleteItemMessage = $localize`:@@featureVehiclesMaintenance-deleteItemMessage:The schedule item is removed; performed maintenance stays in the history.`;
  readonly deleteRecordMessage = $localize`:@@featureVehiclesMaintenance-deleteRecordMessage:The record and its files are removed.`;
  readonly resultBadge = maintenanceResultBadge;

  readonly viewTenantId = toSignal(this.facade.viewTenantId$, { initialValue: null as string | null });
  readonly readOnly = computed(() => this.viewTenantId() === VEHICLES_ALL_TENANTS);
  readonly items = toSignal(this.facade.maintenanceItems$, {
    initialValue: emptyVehicleResource<VehiclePage<VehicleMaintenanceItem>>(),
  });
  readonly records = toSignal(this.facade.maintenanceRecords$, {
    initialValue: emptyVehicleResource<VehiclePage<VehicleMaintenanceRecord>>(),
  });
  readonly mutating = toSignal(this.facade.mutating$, { initialValue: false });
  readonly mutationError = toSignal(this.facade.mutationError$, { initialValue: null as string | null });
  private readonly lastMutation = toSignal(this.facade.lastMutation$, { initialValue: null });

  readonly view = signal<MaintenanceView>('schedule');

  /** The embedding vehicle (vehicle detail page): its maintenance figures above the schedule / history tabs. */
  private readonly vehicleResource = toSignal(this.facade.detail$, { initialValue: null });
  readonly vehicle = computed(() => {
    const data = this.vehicleResource()?.data;

    return data && data.id === this.vehicleId() ? data : null;
  });
  readonly overdueLabel = $localize`:@@featureVehiclesMaintenance-summaryOverdue:Overdue`;
  readonly dueSoonLabel = $localize`:@@featureVehiclesMaintenance-summaryDue:Due soon`;
  readonly odometerLabel = $localize`:@@featureVehiclesMaintenance-summaryOdometer:Odometer`;
  readonly odometer = computed(() => {
    const km = this.vehicle()?.odometerKm;

    return km === undefined || km === null ? '-' : formatKm(km);
  });

  count(value: number | null | undefined): string {
    return value === undefined || value === null ? '-' : String(value);
  }
  readonly dueOnly = signal(false);
  dueOnlyDraft = false;
  readonly filtersOpen = signal(false);

  /** Schedule (server paged and sorted: overdue, due, then by due date). */
  readonly itemPaging = dbServerPaging(
    (query) =>
      this.facade.load({
        key: 'maintenanceItems',
        params: {
          vehicleId: untracked(this.vehicleId) ?? undefined,
          dueOnly: untracked(this.dueOnly) || undefined,
          search: query.search,
          limit: query.pageSize,
          offset: (query.page - 1) * query.pageSize,
        },
      }),
    { filters: () => [this.vehicleId(), this.dueOnly()] },
  );

  /** History of performed maintenance (server paged, newest first). */
  readonly recordPaging = dbServerPaging(
    (query) =>
      this.facade.load({
        key: 'maintenanceRecords',
        params: {
          vehicleId: untracked(this.vehicleId) ?? undefined,
          search: query.search,
          limit: query.pageSize,
          offset: (query.page - 1) * query.pageSize,
        },
      }),
    { filters: () => [this.vehicleId()] },
  );

  readonly itemColumns = computed<FpcTableColumn<VehicleMaintenanceItem>[]>(() => [
    {
      id: 'state',
      label: $localize`:@@featureVehiclesMaintenance-colState:Due`,
      type: 'state',
      state: (row) => dueStateState(row.dueState),
    },
    {
      id: 'title',
      label: $localize`:@@featureVehiclesMaintenance-colTitle:Maintenance`,
      value: (row) => row.title,
      required: true,
      sortable: false,
      priority: 1,
    },
    ...(this.vehicleId()
      ? []
      : [
          {
            id: 'vehicle',
            label: $localize`:@@featureVehiclesMaintenance-colVehicle:Vehicle`,
            value: (row: VehicleMaintenanceItem) => row.licensePlate ?? '-',
            mono: true,
            sortable: false,
            priority: 1 as const,
          },
        ]),
    {
      id: 'kind',
      label: $localize`:@@featureVehiclesMaintenance-colKind:Kind`,
      value: (row) => maintenanceKindLabel(row.kind),
      sortable: false,
      priority: 3,
    },
    {
      id: 'next',
      label: $localize`:@@featureVehiclesMaintenance-colNext:Next due`,
      value: (row) =>
        [
          row.nextDueOn ? formatBillingDate(row.nextDueOn) : null,
          row.nextDueKm !== null ? formatKm(row.nextDueKm) : null,
        ]
          .filter(Boolean)
          .join(', ') || '-',
      sortable: false,
      priority: 1,
    },
    {
      id: 'remaining',
      label: $localize`:@@featureVehiclesMaintenance-colRemaining:Remaining`,
      value: (row) => this.remaining(row),
      sortable: false,
      priority: 2,
    },
    {
      id: 'interval',
      label: $localize`:@@featureVehiclesMaintenance-colInterval:Interval`,
      value: (row) => this.interval(row),
      sortable: false,
      priority: 3,
    },
    {
      id: 'last',
      label: $localize`:@@featureVehiclesMaintenance-colLast:Last done`,
      value: (row) => (row.lastDoneOn ? formatBillingDate(row.lastDoneOn) : '-'),
      sortable: false,
      priority: 3,
    },
  ]);

  readonly recordColumns = computed<FpcTableColumn<VehicleMaintenanceRecord>[]>(() => [
    {
      id: 'date',
      label: $localize`:@@featureVehiclesMaintenance-colDate:Performed`,
      value: (row) => formatBillingDate(row.performedOn),
      required: true,
      sortable: false,
      priority: 1,
    },
    ...(this.vehicleId()
      ? []
      : [
          {
            id: 'vehicle',
            label: $localize`:@@featureVehiclesMaintenance-colVehicle:Vehicle`,
            value: (row: VehicleMaintenanceRecord) => row.licensePlate ?? '-',
            mono: true,
            sortable: false,
            priority: 1 as const,
          },
        ]),
    {
      id: 'title',
      label: $localize`:@@featureVehiclesMaintenance-colTitle:Maintenance`,
      value: (row) => row.title,
      sortable: false,
      priority: 1,
    },
    {
      id: 'result',
      label: $localize`:@@featureVehiclesMaintenance-colResult:Result`,
      value: (row) => maintenanceResultBadge(row.result)?.label ?? '-',
      sortable: false,
      priority: 2,
    },
    {
      id: 'odometer',
      label: $localize`:@@featureVehiclesMaintenance-colOdometer:Odometer`,
      value: (row) => formatKm(row.odometerKm),
      align: 'end',
      sortable: false,
      priority: 3,
    },
    {
      id: 'workshop',
      label: $localize`:@@featureVehiclesMaintenance-colWorkshop:Workshop`,
      value: (row) => row.workshop ?? '-',
      sortable: false,
      priority: 3,
    },
    {
      id: 'cost',
      label: $localize`:@@featureVehiclesMaintenance-colCost:Cost (net)`,
      value: (row) => (row.costNet === null ? '-' : formatBillingMoney(row.costNet, row.currency)),
      align: 'end',
      sortable: false,
      priority: 2,
    },
  ]);

  readonly itemMenu = (_row: VehicleMaintenanceItem): FpcMenuItem[] =>
    this.readOnly()
      ? [dbCopyIdItem()]
      : [
          { id: 'done', label: this.markDoneLabel, icon: 'check2-circle' },
          { id: 'edit', label: DB_DL_EDIT, icon: 'pencil' },
          { id: 'delete', label: DB_DL_DELETE, icon: 'trash', danger: true, dividerBefore: true },
          dbCopyIdItem(),
        ];

  readonly recordMenu = (): FpcMenuItem[] =>
    this.readOnly()
      ? [{ id: 'open', label: DB_DL_OPEN, icon: 'box-arrow-up-right' }, dbCopyIdItem()]
      : [
          { id: 'open', label: DB_DL_OPEN, icon: 'box-arrow-up-right' },
          { id: 'delete', label: DB_DL_DELETE, icon: 'trash', danger: true, dividerBefore: true },
          dbCopyIdItem(),
        ];

  readonly itemFormOpen = signal(false);
  readonly itemFormItem = signal<VehicleMaintenanceItem | null>(null);
  readonly recordFormOpen = signal(false);
  readonly recordFormItem = signal<VehicleMaintenanceItem | null>(null);
  readonly recordFormRecord = signal<VehicleMaintenanceRecord | null>(null);
  readonly confirmDeleteOpen = signal(false);
  readonly deleteTarget = signal<{ kind: 'item' | 'record'; id: string } | null>(null);

  constructor() {
    effect(() => {
      const last = this.lastMutation();

      if (last?.kind === 'deleteMaintenanceItem' || last?.kind === 'deleteMaintenanceRecord') {
        untracked(() => {
          if (this.confirmDeleteOpen()) this.notify.success(vehicleMutationSuccessMessage(last.kind));

          this.confirmDeleteOpen.set(false);
          this.deleteTarget.set(null);
        });
      }
    });
  }

  remaining(row: VehicleMaintenanceItem): string {
    const parts: string[] = [];

    if (row.remainingDays !== null) {
      parts.push(
        row.remainingDays < 0
          ? $localize`:@@featureVehiclesMaintenance-daysOverdue:${Math.abs(row.remainingDays)}:days: days overdue`
          : $localize`:@@featureVehiclesMaintenance-daysLeft:${row.remainingDays}:days: days`,
      );
    }

    if (row.remainingKm !== null) parts.push(formatKm(row.remainingKm));

    return parts.join(', ') || '-';
  }

  interval(row: VehicleMaintenanceItem): string {
    const parts: string[] = [];

    if (row.intervalMonths) {
      parts.push($localize`:@@featureVehiclesMaintenance-everyMonths:${row.intervalMonths}:months: months`);
    }

    if (row.intervalKm) parts.push(formatKm(row.intervalKm));

    return parts.join(', ') || '-';
  }

  setView(view: string | null): void {
    this.view.set(view === 'history' ? 'history' : 'schedule');
  }

  applyFilters(): void {
    this.dueOnly.set(this.dueOnlyDraft);
    this.filtersOpen.set(false);
  }

  clearFilters(): void {
    this.dueOnlyDraft = false;
    this.dueOnly.set(false);
  }

  openItemForm(item: VehicleMaintenanceItem | null = null): void {
    this.itemFormItem.set(item);
    this.itemFormOpen.set(true);
  }

  openRecordForm(item: VehicleMaintenanceItem | null, record: VehicleMaintenanceRecord | null = null): void {
    this.recordFormItem.set(item);
    this.recordFormRecord.set(record);
    this.recordFormOpen.set(true);
  }

  onItemAction(row: VehicleMaintenanceItem, action: string): void {
    if (action === 'done') this.openRecordForm(row);
    else if (action === 'edit') this.openItemForm(row);
    else if (action === 'delete') this.askDelete('item', row.id);
  }

  onRecordAction(row: VehicleMaintenanceRecord, action: string): void {
    if (action === 'open') this.openRecordForm(null, row);
    else if (action === 'delete') this.askDelete('record', row.id);
  }

  askDelete(kind: 'item' | 'record', id: string): void {
    this.facade.clearMutation();
    this.deleteTarget.set({ kind, id });
    this.confirmDeleteOpen.set(true);
  }

  runDelete(): void {
    const target = this.deleteTarget();

    if (!target) return;

    this.facade.mutate(
      target.kind === 'item'
        ? { kind: 'deleteMaintenanceItem', id: target.id }
        : { kind: 'deleteMaintenanceRecord', id: target.id },
    );
  }
}
