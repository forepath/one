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
import { formatBillingDateTime, formatBillingMoney } from '@forepath/decabill/frontend/ui-billing-format';
import { DB_DL_DELETE, DB_DL_OPEN, dbCopyIdItem } from '@forepath/decabill/frontend/ui-texts';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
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
import { saveFile } from '@forepath/shared/frontend/util-download';
import { firstValueFrom } from 'rxjs';

import { billingDownloadErrorMessage } from '../../shared/download-error';
import { dbServerPaging } from '../../shared/server-paging';
import { VehicleAccidentFormComponent } from '../vehicle-accident-form/vehicle-accident-form.component';
import { VehicleBadgeRowComponent } from '../vehicle-badge-row/vehicle-badge-row.component';
import { VehicleSelectComponent } from '../vehicle-select/vehicle-select.component';
import {
  accidentFaultLabel,
  accidentStatusChangedMessage,
  accidentStatusLabel,
  accidentStatusState,
  emptyVehicleResource,
  VEHICLE_ACCIDENT_STATUSES,
  vehicleMutationSuccessMessage,
  VEHICLES_ALL_TENANTS,
} from '../vehicles-ui';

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
  templateUrl: './vehicle-accidents-list.component.html',
})
export class VehicleAccidentsListComponent {
  readonly vehicleId = input<string | null>(null);
  /** Only this driver's entries (employee profile); new entries get the driver preset. */
  readonly driverUserId = input<string | null>(null);
  /** Display name stored with the driver of new entries. */
  readonly driverName = input<string | null>(null);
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
  private readonly notify = inject(NotifyService);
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
          driverUserId: untracked(this.driverUserId) ?? undefined,
          accidentStatus: f.status || undefined,
          openOnly: f.openOnly || undefined,
          search: query.search,
          limit: query.pageSize,
          offset: (query.page - 1) * query.pageSize,
        },
      });
    },
    { filters: () => [this.vehicleId(), this.driverUserId(), this.filters()] },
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
  /** Target status of the row-menu status step in flight (its result is toasted). */
  private advancingTo: string | null = null;

  constructor() {
    effect(() => {
      const last = this.lastMutation();

      if (last?.kind === 'deleteAccident') {
        untracked(() => {
          if (this.confirmDeleteOpen()) this.notify.success(vehicleMutationSuccessMessage(last.kind));

          this.confirmDeleteOpen.set(false);
          this.deleteTarget.set(null);
        });
      } else if (last?.kind === 'updateAccident') {
        untracked(() => {
          const status = this.advancingTo;

          if (status) {
            this.advancingTo = null;
            this.notify.success(accidentStatusChangedMessage(status));
          }
        });
      }
    });

    // A status step runs from the row menu (no dialog): its failure is a toast.
    effect(() => {
      const error = this.mutationError();

      if (error) {
        untracked(() => {
          if (this.advancingTo) {
            this.advancingTo = null;
            this.notify.error(error);
          }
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
        this.advancingTo = next;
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
    try {
      const blob = await firstValueFrom(this.service.downloadAccidentReport(row.id, this.viewTenantId() ?? undefined));

      saveFile(blob, `accident-report-${row.accidentNumber}.pdf`);
    } catch (error) {
      this.notify.error(billingDownloadErrorMessage(error));
    }
  }
}
