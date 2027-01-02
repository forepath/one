import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  type VehicleFuelEntry,
  type VehiclePage,
  VehiclesFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDateTime, formatBillingMoney } from '@forepath/decabill/frontend/ui-billing-format';
import { DB_DL_OPEN, DB_DL_VOID, dbCopyIdItem } from '@forepath/decabill/frontend/ui-texts';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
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

import { dbServerPaging } from '../../shared/server-paging';
import { VehicleFuelFormComponent } from '../vehicle-fuel-form/vehicle-fuel-form.component';
import { VehicleSelectComponent } from '../vehicle-select/vehicle-select.component';
import { VehicleVoidDialogComponent } from '../vehicle-void-dialog/vehicle-void-dialog.component';
import {
  emptyVehicleResource,
  energyTypeLabel,
  energyUnitLabel,
  formatKm,
  formatVehicleNumber,
  fuelKindLabel,
  paymentMethodLabel,
  vehicleMutationSuccessMessage,
  VEHICLES_ALL_TENANTS,
} from '../vehicles-ui';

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
  templateUrl: './vehicle-fuel-list.component.html',
})
export class VehicleFuelListComponent {
  /** Only the entries of this vehicle (vehicle detail page). */
  readonly vehicleId = input<string | null>(null);
  /** Only this driver's entries (employee profile); new entries get the driver preset. */
  readonly driverUserId = input<string | null>(null);
  /** Display name stored with the driver of new entries. */
  readonly driverName = input<string | null>(null);

  private readonly facade = inject(VehiclesFacade);
  private readonly notify = inject(NotifyService);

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
          driverUserId: untracked(this.driverUserId) ?? undefined,
          from: f.from || undefined,
          to: f.to || undefined,
          search: query.search,
          limit: query.pageSize,
          offset: (query.page - 1) * query.pageSize,
        },
      });
    },
    { filters: () => [this.vehicleId(), this.driverUserId(), this.filters()] },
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
          if (this.voidOpen()) this.notify.success(vehicleMutationSuccessMessage(last.kind));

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
