import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, inject, input, model, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  AdminVehiclesService,
  type VehicleFuelEntry,
  VehiclesFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDateTime, formatBillingMoney } from '@forepath/decabill/frontend/ui-billing-format';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcFormCheckComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcKeyValueListComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  type FpcKeyValueItem,
} from '@forepath/shared/frontend/ui-components';
import { type ModalSwapState } from '@forepath/shared/frontend/util-modal-flow';
import { numberInputValue } from '@forepath/shared/frontend/util-number-input';
import { firstValueFrom } from 'rxjs';

import { BillingAdminUserSelectComponent } from '../../billing-admin-user-select/billing-admin-user-select.component';
import { CostCenterSelectComponent } from '../../cost-centers/cost-center-select/cost-center-select.component';
import { CurrencySelectComponent } from '../../shared/currency-select/currency-select.component';
import { VehicleAttachmentsComponent } from '../vehicle-attachments/vehicle-attachments.component';
import {
  emptyVehicleLocation,
  VehicleLocationFieldComponent,
  type VehicleLocationValue,
} from '../vehicle-location-field/vehicle-location-field.component';
import { VehicleRecordSelectComponent } from '../vehicle-record-select/vehicle-record-select.component';
import { VehicleSelectComponent } from '../vehicle-select/vehicle-select.component';
import {
  defaultEnergyType,
  defaultEnergyUnit,
  energyTypeLabel,
  energyUnitLabel,
  formatKm,
  formatVehicleNumber,
  fromLocalInput,
  fuelKindLabel,
  paymentMethodLabel,
  textOrNull,
  toLocalInput,
  VEHICLE_ENERGY_TYPES,
  VEHICLE_ENERGY_UNITS,
  VEHICLE_FUEL_KINDS,
  VEHICLE_PAYMENT_METHODS,
  vehicleMutationSuccessMessage,
} from '../vehicles-ui';

interface FuelForm {
  vehicleId: string | null;
  kind: string;
  energyType: string;
  unit: string;
  fueledAt: string;
  quantity: string | number;
  odometerKm: string | number;
  fullTank: boolean;
  amountGross: string | number;
  vatRate: string | number;
  currency: string;
  paymentMethod: string;
  station: string;
  location: VehicleLocationValue;
  driverUserId: string;
  driverName: string;
  costCenterId: string | null;
  supplierInvoiceId: string | null;
  notes: string;
}

function emptyForm(vehicleId: string | null): FuelForm {
  return {
    vehicleId,
    kind: 'fuel',
    energyType: 'petrol',
    unit: 'l',
    fueledAt: toLocalInput(new Date()),
    quantity: '',
    odometerKm: '',
    fullTank: true,
    amountGross: '',
    vatRate: 19,
    currency: 'EUR',
    paymentMethod: 'bank',
    station: '',
    location: emptyVehicleLocation(),
    driverUserId: '',
    driverName: '',
    costCenterId: null,
    supplierInvoiceId: null,
    notes: '',
  };
}

/**
 * Records a refuelling / charging (a booking: it posts its expense unless a supplier invoice covers it). Existing
 * entries are immutable: only notes and the covering supplier invoice change; receipts are attached as files.
 */
@Component({
  selector: 'framework-vehicle-fuel-form',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    BillingAdminUserSelectComponent,
    CostCenterSelectComponent,
    CurrencySelectComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcKeyValueListComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    VehicleAttachmentsComponent,
    VehicleLocationFieldComponent,
    VehicleRecordSelectComponent,
    VehicleSelectComponent,
    FpcFormCheckComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './vehicle-fuel-form.component.html',
})
export class VehicleFuelFormComponent {
  readonly open = model(false);
  readonly receiptsLabel = $localize`:@@featureVehiclesFuel-receipts:Receipts`;
  /** Swap state shared with the attachments list, whose dialogs swap with this modal. */
  readonly attachmentsSwap: ModalSwapState = { suspended: false };
  /** Entry to show / annotate (`null` = new entry). */
  readonly entry = input<VehicleFuelEntry | null>(null);
  readonly vehicleId = input<string | null>(null);
  readonly readOnly = input(false);
  /** Fixed driver (e.g. employee profile): new entries get it and the driver fields are hidden. */
  readonly presetDriverUserId = input<string | null>(null);
  /** Display name stored with the preset driver. */
  readonly presetDriverName = input<string | null>(null);

  private readonly facade = inject(VehiclesFacade);
  private readonly notify = inject(NotifyService);
  private readonly service = inject(AdminVehiclesService);

  readonly createTitle = $localize`:@@featureVehiclesFuel-create:Record refuelling or charging`;
  readonly entryTitle = $localize`:@@featureVehiclesFuel-entry:Fuel entry`;
  readonly kinds = VEHICLE_FUEL_KINDS;
  readonly energyTypes = VEHICLE_ENERGY_TYPES;
  readonly units = VEHICLE_ENERGY_UNITS;
  readonly paymentMethods = VEHICLE_PAYMENT_METHODS;
  readonly kindLabel = fuelKindLabel;
  readonly energyLabel = energyTypeLabel;
  readonly unitLabel = energyUnitLabel;
  readonly paymentLabel = paymentMethodLabel;
  readonly noCostCenterLabel = $localize`:@@featureVehiclesFuel-costCenterDefault:Vehicle's cost center`;

  readonly mutating = toSignal(this.facade.mutating$, { initialValue: false });
  readonly mutationError = toSignal(this.facade.mutationError$, { initialValue: null as string | null });
  readonly viewTenantId = toSignal(this.facade.viewTenantId$, { initialValue: null as string | null });
  private readonly lastMutation = toSignal(this.facade.lastMutation$, { initialValue: null });

  form: FuelForm = emptyForm(null);
  readonly submitted = signal(false);

  constructor() {
    effect(() => {
      if (this.open()) {
        // Back from the attachments' preview / delete dialog (modal swap): keep the edits in progress.
        if (this.attachmentsSwap.restoring) {
          this.attachmentsSwap.restoring = false;

          return;
        }

        untracked(() => {
          const entry = this.entry();

          this.facade.clearMutation();
          this.submitted.set(false);
          this.form = entry
            ? { ...emptyForm(entry.vehicleId), notes: entry.notes ?? '', supplierInvoiceId: entry.supplierInvoiceId }
            : emptyForm(this.vehicleId());

          const presetDriverUserId = this.presetDriverUserId();

          if (!entry && presetDriverUserId) {
            this.form.driverUserId = presetDriverUserId;
            this.form.driverName = this.presetDriverName() ?? '';
          }

          if (!entry && this.form.vehicleId) void this.applyVehicleDefaults(this.form.vehicleId);
        });
      }
    });

    effect(() => {
      const last = this.lastMutation();

      if (last && (last.kind === 'createFuel' || last.kind === 'updateFuel')) {
        untracked(() => {
          if (this.submitted()) {
            this.submitted.set(false);
            this.notify.success(vehicleMutationSuccessMessage(last.kind));
            this.open.set(false);
          }
        });
      }
    });
  }

  get editing(): boolean {
    return this.entry() !== null;
  }

  /** The driver fields are hidden while the driver is fixed by {@link presetDriverUserId}. */
  driverLocked(): boolean {
    const preset = this.presetDriverUserId();
    const entry = this.entry();

    return Boolean(preset) && (!entry || entry.driverUserId === preset);
  }

  /** Read-only facts of an existing entry. */
  items(entry: VehicleFuelEntry): FpcKeyValueItem[] {
    return [
      { key: 'number', label: $localize`:@@featureVehiclesFuel-number:Entry`, value: entry.entryNumber, mono: true },
      { key: 'vehicle', label: $localize`:@@featureVehiclesFuel-vehicle:Vehicle`, value: entry.licensePlate ?? '-' },
      {
        key: 'date',
        label: $localize`:@@featureVehiclesFuel-date:Date`,
        value: formatBillingDateTime(entry.fueledAt),
      },
      {
        key: 'quantity',
        label: $localize`:@@featureVehiclesFuel-quantity:Quantity`,
        value: `${formatVehicleNumber(entry.quantity, 3)} ${energyUnitLabel(entry.unit)}`,
        hint: `${fuelKindLabel(entry.kind)}, ${energyTypeLabel(entry.energyType)}`,
      },
      {
        key: 'amount',
        label: $localize`:@@featureVehiclesFuel-amount:Amount (gross)`,
        value: formatBillingMoney(entry.amountGross, entry.currency),
        hint: `${formatBillingMoney(entry.amountNet, entry.currency)} + ${formatBillingMoney(entry.vatAmount, entry.currency)} (${formatVehicleNumber(entry.vatRate)} %)`,
      },
      {
        key: 'odometer',
        label: $localize`:@@featureVehiclesFuel-odometer:Odometer`,
        value: formatKm(entry.odometerKm),
      },
      {
        key: 'consumption',
        label: $localize`:@@featureVehiclesFuel-consumption:Consumption per 100 km`,
        value:
          entry.consumptionPer100Km === null
            ? '-'
            : `${formatVehicleNumber(entry.consumptionPer100Km, 2)} ${energyUnitLabel(entry.unit)}`,
      },
      {
        key: 'payment',
        label: $localize`:@@featureVehiclesFuel-payment:Payment`,
        value: paymentMethodLabel(entry.paymentMethod),
      },
      {
        key: 'station',
        label: $localize`:@@featureVehiclesFuel-station:Station`,
        value: entry.station ?? '-',
        hint: entry.address,
      },
      { key: 'driver', label: $localize`:@@featureVehiclesFuel-driver:Driver`, value: entry.driverName ?? '-' },
    ];
  }

  onVehicleChange(vehicleId: string | null): void {
    this.form.vehicleId = vehicleId;

    if (vehicleId && !this.editing) void this.applyVehicleDefaults(vehicleId);
  }

  onKindChange(kind: string): void {
    this.form.kind = kind;

    if (kind === 'charging') this.onEnergyChange('electricity');
  }

  onEnergyChange(type: string): void {
    this.form.energyType = type;
    this.form.unit = defaultEnergyUnit(type);
  }

  valid(): boolean {
    const f = this.form;

    if (this.editing) return true;

    const quantity = numberInputValue(f.quantity);
    const amount = numberInputValue(f.amountGross);

    return Boolean(
      f.vehicleId && fromLocalInput(f.fueledAt) && quantity !== null && quantity > 0 && amount !== null && amount >= 0,
    );
  }

  submit(): void {
    if (!this.valid()) return;

    const f = this.form;
    const entry = this.entry();

    this.submitted.set(true);

    if (entry) {
      this.facade.mutate({
        kind: 'updateFuel',
        id: entry.id,
        dto: {
          notes: textOrNull(f.notes),
          ...(entry.paymentMethod === 'supplier_invoice' ? { supplierInvoiceId: f.supplierInvoiceId || null } : {}),
        },
      });

      return;
    }

    this.facade.mutate({
      kind: 'createFuel',
      dto: {
        vehicleId: f.vehicleId as string,
        kind: f.kind,
        energyType: f.energyType,
        unit: f.unit,
        fueledAt: fromLocalInput(f.fueledAt) as string,
        quantity: numberInputValue(f.quantity) ?? 0,
        amountGross: numberInputValue(f.amountGross) ?? 0,
        vatRate: numberInputValue(f.vatRate) ?? 0,
        odometerKm: numberInputValue(f.odometerKm),
        fullTank: f.fullTank,
        currency: f.currency || undefined,
        paymentMethod: f.paymentMethod,
        station: textOrNull(f.station),
        address: textOrNull(f.location.address),
        lat: f.location.lat,
        lon: f.location.lon,
        driverUserId: f.driverUserId || null,
        driverName: textOrNull(f.driverName),
        costCenterId: f.costCenterId || null,
        supplierInvoiceId: f.paymentMethod === 'supplier_invoice' ? f.supplierInvoiceId || null : null,
        notes: textOrNull(f.notes),
      },
    });
  }

  /** Energy type / unit / currency / driver from the chosen vehicle. */
  private async applyVehicleDefaults(vehicleId: string): Promise<void> {
    try {
      const vehicle = await firstValueFrom(this.service.get(vehicleId, this.viewTenantId() ?? undefined));

      if (this.form.vehicleId !== vehicleId) return;

      const energy = defaultEnergyType(vehicle.fuelType);

      this.form.kind = energy === 'electricity' ? 'charging' : 'fuel';
      this.form.energyType = energy;
      this.form.unit = defaultEnergyUnit(energy);
      this.form.currency = vehicle.currency || this.form.currency;

      if (!this.form.driverUserId && !this.form.driverName) {
        this.form.driverUserId = vehicle.defaultDriverUserId ?? '';
        this.form.driverName = vehicle.defaultDriverName ?? '';
      }
    } catch {
      // Defaults only; the form stays usable.
    }
  }
}
