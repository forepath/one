import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  type VehicleFuelEntry,
  type VehiclePage,
  VehiclesFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
  type FpcTableState,
} from '@forepath/shared/frontend/ui-components';

import { formatBillingDateTime, formatBillingMoney } from '../billing-format';
import { DB_DL_OPEN, DB_DL_VOID, dbCopyIdItem } from '../shared/data-list';
import { dbServerPaging } from '../shared/server-paging';

import { VehicleFuelFormComponent } from './vehicle-fuel-form.component';
import { VehicleSelectComponent } from './vehicle-select.component';
import { VehicleVoidDialogComponent } from './vehicle-void-dialog.component';
import {
  emptyVehicleResource,
  energyTypeLabel,
  energyUnitLabel,
  formatKm,
  formatVehicleNumber,
  fuelKindLabel,
  paymentMethodLabel,
  VEHICLES_ALL_TENANTS,
} from './vehicles-ui';

interface FuelFilters {
  vehicleId: string | null;
  from: string;
  to: string;
}

function emptyFilters(): FuelFilters {
  return { vehicleId: null, from: '', to: '' };
}

/** Booking state of a fuel entry (voided, books its expense, or covered by a supplier invoice). */
export function fuelEntryState(row: VehicleFuelEntry): FpcTableState {
  if (row.voidedAt) {
    return { label: $localize`:@@featureVehiclesFuel-voided:Voided`, tone: 'neutral', icon: 'slash-circle' };
  }

  return row.booksExpense
    ? { label: $localize`:@@featureVehiclesFuel-booksExpense:Books expense`, tone: 'success', icon: 'journal-check' }
    : {
        label: $localize`:@@featureVehiclesFuel-coveredByInvoice:Covered by supplier invoice`,
        tone: 'info',
        icon: 'receipt',
      };
}

/**
 * Fuel and charging entries of all vehicles or one vehicle: server paged, filters, record new entries, open (notes,
 * supplier invoice, receipts) and void with reason. Entries are bookings and never deleted.
 */
@Component({
  selector: 'framework-vehicle-fuel-list',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcTableCellDirective,
    VehicleFuelFormComponent,
    VehicleSelectComponent,
    VehicleVoidDialogComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  template: `
    @if (mutationError(); as error) {
      @if (!formOpen() && !voidOpen()) {
        <fpc-alert [flush]="true" variant="danger" [message]="error" />
      }
    }
    <fpc-data-table
      class="flex-grow-1 min-h-0"
      [ariaLabel]="tableTitle"
      [columns]="columns()"
      [rows]="fuel().data?.items ?? []"
      [clientSort]="false"
      paging="server"
      [total]="fuel().data?.total ?? 0"
      [(page)]="paging.page"
      [(pageSize)]="paging.pageSize"
      [(query)]="paging.search"
      [searchPlaceholder]="searchPlaceholder"
      persistKey="decabill-vehicle-fuel"
      showFilterButton
      [(filtersOpen)]="filtersOpen"
      [filtersActive]="activeFilterCount()"
      (filtersApplied)="applyFilters()"
      (filtersCleared)="clearFilters()"
      [loading]="fuel().loading"
      refreshable
      (refresh)="paging.reload()"
      [error]="fuel().error"
      [rowMenu]="rowMenu"
      (rowAction)="onRowAction($event.row, $event.item.id)"
      (rowActivate)="openEntry($event)"
      emptyIcon="fuel-pump"
      data-testid="vehicle-fuel-table"
    >
      @if (!readOnly()) {
        <fpc-button
          fpcDataTableToolbar
          variant="primary"
          iconOnly
          [disabled]="mutating()"
          [title]="createLabel"
          [ariaLabel]="createLabel"
          (clicked)="openCreate()"
          data-testid="vehicle-fuel-create"
        >
          <i class="bi bi-plus-lg" aria-hidden="true"></i>
        </fpc-button>
      }
      @if (!vehicleId()) {
        <fpc-form-field
          fpcDataTableFilters
          forId="vehicleFuelFilterVehicle"
          i18n-label="@@featureVehiclesTrip-vehicle"
          label="Vehicle"
        >
          <framework-vehicle-select
            inputId="vehicleFuelFilterVehicle"
            [(vehicleId)]="draft.vehicleId"
            [viewTenantId]="viewTenantId()"
          />
        </fpc-form-field>
      }
      <fpc-form-field
        fpcDataTableFilters
        forId="vehicleFuelFilterFrom"
        i18n-label="@@featureVehicles-from"
        label="From"
      >
        <fpc-form-control
          controlId="vehicleFuelFilterFrom"
          name="vehicleFuelFilterFrom"
          inputType="date"
          [(ngModel)]="draft.from"
        />
      </fpc-form-field>
      <fpc-form-field fpcDataTableFilters forId="vehicleFuelFilterTo" i18n-label="@@featureVehicles-to" label="To">
        <fpc-form-control
          controlId="vehicleFuelFilterTo"
          name="vehicleFuelFilterTo"
          inputType="date"
          [(ngModel)]="draft.to"
        />
      </fpc-form-field>

      <ng-template fpcTableCell="kind" let-row>
        <fpc-badge
          [tone]="row.kind === 'charging' ? 'info' : 'neutral'"
          [icon]="row.kind === 'charging' ? 'ev-station' : 'fuel-pump'"
          size="sm"
          >{{ kindLabel(row.kind) }}</fpc-badge
        >
      </ng-template>

      <span fpcDataTableEmpty>
        <fpc-empty-state
          size="sm"
          icon="fuel-pump"
          i18n-message="@@featureVehiclesFuel-empty"
          message="No refuelling or charging recorded yet."
        />
      </span>
    </fpc-data-table>

    <framework-vehicle-fuel-form
      [(open)]="formOpen"
      [entry]="formEntry()"
      [vehicleId]="vehicleId()"
      [readOnly]="readOnly()"
    />
    <framework-vehicle-void-dialog
      [(open)]="voidOpen"
      [title]="voidTitle"
      [message]="voidMessage"
      [busy]="mutating()"
      [error]="mutationError()"
      (confirmed)="runVoid($event)"
    />
  `,
})
export class VehicleFuelListComponent {
  /** Only the entries of this vehicle (vehicle detail page). */
  readonly vehicleId = input<string | null>(null);

  private readonly facade = inject(VehiclesFacade);

  readonly tableTitle = $localize`:@@featureVehiclesFuel-title:Fuel and charging`;
  readonly searchPlaceholder = $localize`:@@featureVehiclesFuel-search:Search entry, station or driver`;
  readonly createLabel = $localize`:@@featureVehiclesFuel-create:Record refuelling or charging`;
  readonly voidTitle = $localize`:@@featureVehiclesFuel-voidTitle:Void fuel entry`;
  readonly voidMessage = $localize`:@@featureVehiclesFuel-voidMessage:The entry stays on record, marked void with the reason; its booking is reversed.`;
  readonly kindLabel = fuelKindLabel;

  readonly viewTenantId = toSignal(this.facade.viewTenantId$, { initialValue: null as string | null });
  readonly readOnly = computed(() => this.viewTenantId() === VEHICLES_ALL_TENANTS);
  readonly fuel = toSignal(this.facade.fuel$, { initialValue: emptyVehicleResource<VehiclePage<VehicleFuelEntry>>() });
  readonly mutating = toSignal(this.facade.mutating$, { initialValue: false });
  readonly mutationError = toSignal(this.facade.mutationError$, { initialValue: null as string | null });
  private readonly lastMutation = toSignal(this.facade.lastMutation$, { initialValue: null });

  readonly filters = signal<FuelFilters>(emptyFilters());
  draft: FuelFilters = emptyFilters();
  readonly filtersOpen = signal(false);
  readonly activeFilterCount = computed(() => {
    const f = this.filters();

    return [f.vehicleId, f.from || f.to].filter(Boolean).length;
  });

  readonly paging = dbServerPaging(
    (query) => {
      const f = untracked(this.filters);

      this.facade.load({
        key: 'fuel',
        params: {
          vehicleId: untracked(this.vehicleId) ?? f.vehicleId ?? undefined,
          from: f.from || undefined,
          to: f.to || undefined,
          search: query.search,
          limit: query.pageSize,
          offset: (query.page - 1) * query.pageSize,
        },
      });
    },
    { filters: () => [this.vehicleId(), this.filters()] },
  );

  readonly columns = computed<FpcTableColumn<VehicleFuelEntry>[]>(() => [
    { id: 'state', label: $localize`:@@featureVehiclesFuel-colState:Booking`, type: 'state', state: fuelEntryState },
    {
      id: 'date',
      label: $localize`:@@featureVehiclesFuel-colDate:Date`,
      value: (row) => formatBillingDateTime(row.fueledAt),
      required: true,
      sortable: false,
      priority: 1,
    },
    ...(this.vehicleId()
      ? []
      : [
          {
            id: 'vehicle',
            label: $localize`:@@featureVehiclesFuel-colVehicle:Vehicle`,
            value: (row: VehicleFuelEntry) => row.licensePlate ?? '-',
            mono: true,
            sortable: false,
            priority: 1 as const,
          },
        ]),
    {
      id: 'kind',
      label: $localize`:@@featureVehiclesFuel-colKind:Kind`,
      value: (row) => fuelKindLabel(row.kind),
      sortable: false,
      priority: 3,
    },
    {
      id: 'quantity',
      label: $localize`:@@featureVehiclesFuel-colQuantity:Quantity`,
      value: (row) =>
        `${formatVehicleNumber(row.quantity, 3)} ${energyUnitLabel(row.unit)} ${energyTypeLabel(row.energyType)}`,
      align: 'end',
      sortable: false,
      priority: 1,
    },
    {
      id: 'amount',
      label: $localize`:@@featureVehiclesFuel-colAmount:Amount (gross)`,
      value: (row) => formatBillingMoney(row.amountGross, row.currency),
      align: 'end',
      sortable: false,
      priority: 1,
    },
    {
      id: 'odometer',
      label: $localize`:@@featureVehiclesFuel-colOdometer:Odometer`,
      value: (row) => formatKm(row.odometerKm),
      align: 'end',
      sortable: false,
      priority: 3,
    },
    {
      id: 'consumption',
      label: $localize`:@@featureVehiclesFuel-colConsumption:Per 100 km`,
      value: (row) =>
        row.consumptionPer100Km === null
          ? '-'
          : `${formatVehicleNumber(row.consumptionPer100Km, 2)} ${energyUnitLabel(row.unit)}`,
      align: 'end',
      sortable: false,
      priority: 2,
    },
    {
      id: 'payment',
      label: $localize`:@@featureVehiclesFuel-colPayment:Payment`,
      value: (row) => paymentMethodLabel(row.paymentMethod),
      sortable: false,
      priority: 3,
    },
    {
      id: 'station',
      label: $localize`:@@featureVehiclesFuel-colStation:Station`,
      value: (row) => row.station ?? row.address ?? '-',
      sortable: false,
      priority: 3,
    },
    {
      id: 'number',
      label: $localize`:@@featureVehiclesFuel-colNumber:Entry`,
      value: (row) => row.entryNumber,
      mono: true,
      sortable: false,
      priority: 3,
      hidden: true,
    },
  ]);

  readonly rowMenu = (row: VehicleFuelEntry): FpcMenuItem[] => {
    const items: FpcMenuItem[] = [{ id: 'open', label: DB_DL_OPEN, icon: 'box-arrow-up-right' }];

    if (!this.readOnly() && !row.voidedAt) {
      items.push({ id: 'void', label: DB_DL_VOID, icon: 'slash-circle', danger: true, dividerBefore: true });
    }

    items.push(dbCopyIdItem());

    return items;
  };

  readonly formOpen = signal(false);
  readonly formEntry = signal<VehicleFuelEntry | null>(null);
  readonly voidOpen = signal(false);
  readonly voidTarget = signal<VehicleFuelEntry | null>(null);

  constructor() {
    effect(() => {
      const last = this.lastMutation();

      if (last?.kind === 'voidFuel') {
        untracked(() => {
          this.voidOpen.set(false);
          this.voidTarget.set(null);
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

  openCreate(): void {
    this.formEntry.set(null);
    this.formOpen.set(true);
  }

  openEntry(row: VehicleFuelEntry): void {
    this.formEntry.set(row);
    this.formOpen.set(true);
  }

  onRowAction(row: VehicleFuelEntry, action: string): void {
    if (action === 'open') this.openEntry(row);
    else if (action === 'void') {
      this.facade.clearMutation();
      this.voidTarget.set(row);
      this.voidOpen.set(true);
    }
  }

  runVoid(reason: string): void {
    const target = this.voidTarget();

    if (target) this.facade.mutate({ kind: 'voidFuel', id: target.id, reason });
  }
}
