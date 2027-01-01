import { ChangeDetectionStrategy, Component, effect, inject, input, model, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  type Vehicle,
  type VehicleInput,
  VehiclesFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import { numberInputValue } from '@forepath/shared/frontend/util-number-input';

import { BillingAdminUserSelectComponent } from '../../billing-admin-user-select/billing-admin-user-select.component';
import { CostCenterSelectComponent } from '../../cost-centers/cost-center-select/cost-center-select.component';
import { CurrencySelectComponent } from '../../shared/currency-select/currency-select.component';
import { VehicleRecordSelectComponent } from '../vehicle-record-select/vehicle-record-select.component';
import { resetVehicleOptionsCache } from '../vehicle-select/vehicle-select.component';
import {
  textOrNull,
  VEHICLE_CATEGORIES,
  VEHICLE_FUEL_TYPES,
  VEHICLE_OWNERSHIPS,
  VEHICLE_STATUSES,
  VEHICLE_TYPES,
  vehicleFuelTypeLabel,
  vehicleMutationSuccessMessage,
  vehicleOwnershipLabel,
  vehicleStatusLabel,
  vehicleTypeLabel,
} from '../vehicles-ui';

type Num = string | number;

interface VehicleForm {
  licensePlate: string;
  vin: string;
  type: string;
  category: string;
  make: string;
  model: string;
  variant: string;
  color: string;
  modelYear: Num;
  firstRegistrationOn: string;
  fuelType: string;
  tankCapacityL: Num;
  batteryCapacityKwh: Num;
  seats: Num;
  grossWeightKg: Num;
  co2GKm: Num;
  listPriceGross: Num;
  currency: string;
  ownership: string;
  acquiredOn: string;
  disposedOn: string;
  status: string;
  initialOdometerKm: Num;
  defaultDriverUserId: string;
  defaultDriverName: string;
  fixedAssetId: string | null;
  inventoryWarehouseId: string | null;
  insurer: string;
  insurancePolicyNumber: string;
  expenseAccountNumber: string;
  costCenterId: string | null;
  notes: string;
}

const str = (value: string | null | undefined) => value ?? '';
const num = (value: number | null | undefined): Num => (value === null || value === undefined ? '' : value);

function emptyForm(): VehicleForm {
  return {
    licensePlate: '',
    vin: '',
    type: 'car',
    category: 'M1',
    make: '',
    model: '',
    variant: '',
    color: '',
    modelYear: '',
    firstRegistrationOn: '',
    fuelType: 'petrol',
    tankCapacityL: '',
    batteryCapacityKwh: '',
    seats: '',
    grossWeightKg: '',
    co2GKm: '',
    listPriceGross: '',
    currency: 'EUR',
    ownership: 'owned',
    acquiredOn: '',
    disposedOn: '',
    status: 'active',
    initialOdometerKm: 0,
    defaultDriverUserId: '',
    defaultDriverName: '',
    fixedAssetId: null,
    inventoryWarehouseId: null,
    insurer: '',
    insurancePolicyNumber: '',
    expenseAccountNumber: '',
    costCenterId: null,
    notes: '',
  };
}

function formFromVehicle(v: Vehicle): VehicleForm {
  return {
    licensePlate: v.licensePlate,
    vin: str(v.vin),
    type: v.type,
    category: str(v.category),
    make: str(v.make),
    model: str(v.model),
    variant: str(v.variant),
    color: str(v.color),
    modelYear: num(v.modelYear),
    firstRegistrationOn: str(v.firstRegistrationOn),
    fuelType: v.fuelType,
    tankCapacityL: num(v.tankCapacityL),
    batteryCapacityKwh: num(v.batteryCapacityKwh),
    seats: num(v.seats),
    grossWeightKg: num(v.grossWeightKg),
    co2GKm: num(v.co2GKm),
    listPriceGross: num(v.listPriceGross),
    currency: v.currency || 'EUR',
    ownership: v.ownership,
    acquiredOn: str(v.acquiredOn),
    disposedOn: str(v.disposedOn),
    status: v.status,
    initialOdometerKm: v.initialOdometerKm,
    defaultDriverUserId: str(v.defaultDriverUserId),
    defaultDriverName: str(v.defaultDriverName),
    fixedAssetId: v.fixedAssetId,
    inventoryWarehouseId: v.inventoryWarehouseId,
    insurer: str(v.insurer),
    insurancePolicyNumber: str(v.insurancePolicyNumber),
    expenseAccountNumber: str(v.expenseAccountNumber),
    costCenterId: v.costCenterId,
    notes: str(v.notes),
  };
}

/** Create / edit a vehicle (registration data, energy, ownership, default driver, accounting links, insurance). */
@Component({
  selector: 'framework-vehicle-form',
  standalone: true,
  imports: [
    FormsModule,
    BillingAdminUserSelectComponent,
    CostCenterSelectComponent,
    CurrencySelectComponent,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    VehicleRecordSelectComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './vehicle-form.component.html',
})
export class VehicleFormComponent {
  readonly open = model(false);
  /** Vehicle to edit (`null` = new vehicle). */
  readonly vehicle = input<Vehicle | null>(null);

  private readonly facade = inject(VehiclesFacade);
  private readonly notify = inject(NotifyService);

  readonly createTitle = $localize`:@@featureVehicles-create:New vehicle`;
  readonly editTitle = $localize`:@@featureVehicles-edit:Edit vehicle`;
  readonly noCostCenterLabel = $localize`:@@featureVehicles-costCenterNone:No cost center (search to choose)`;
  readonly types = VEHICLE_TYPES;
  readonly categories = VEHICLE_CATEGORIES;
  readonly fuelTypes = VEHICLE_FUEL_TYPES;
  readonly ownerships = VEHICLE_OWNERSHIPS;
  readonly statuses = VEHICLE_STATUSES;
  readonly typeLabel = vehicleTypeLabel;
  readonly fuelLabel = vehicleFuelTypeLabel;
  readonly ownershipLabel = vehicleOwnershipLabel;
  readonly statusLabel = vehicleStatusLabel;

  readonly mutating = toSignal(this.facade.mutating$, { initialValue: false });
  readonly mutationError = toSignal(this.facade.mutationError$, { initialValue: null as string | null });
  readonly viewTenantId = toSignal(this.facade.viewTenantId$, { initialValue: null as string | null });
  private readonly lastMutation = toSignal(this.facade.lastMutation$, { initialValue: null });

  form: VehicleForm = emptyForm();
  private readonly submitted = signal(false);

  constructor() {
    effect(() => {
      if (this.open()) {
        untracked(() => {
          const vehicle = this.vehicle();

          this.facade.clearMutation();
          this.submitted.set(false);
          this.form = vehicle ? formFromVehicle(vehicle) : emptyForm();
        });
      }
    });

    effect(() => {
      const last = this.lastMutation();

      if (last && (last.kind === 'createVehicle' || last.kind === 'updateVehicle')) {
        untracked(() => {
          if (this.submitted()) {
            this.submitted.set(false);
            this.notify.success(vehicleMutationSuccessMessage(last.kind));
            resetVehicleOptionsCache();
            this.open.set(false);
          }
        });
      }
    });
  }

  get electric(): boolean {
    return this.form.fuelType === 'electric';
  }

  get combustion(): boolean {
    return this.form.fuelType !== 'electric' && this.form.fuelType !== 'none';
  }

  get chargeable(): boolean {
    return this.form.fuelType === 'electric' || this.form.fuelType === 'plug_in_hybrid';
  }

  valid(): boolean {
    const f = this.form;
    const plate = f.licensePlate.trim();

    return plate.length > 0 && plate.length <= 20 && (numberInputValue(f.initialOdometerKm) ?? 0) >= 0;
  }

  submit(): void {
    if (!this.valid()) return;

    const f = this.form;
    const vehicle = this.vehicle();
    const dto: VehicleInput = {
      licensePlate: f.licensePlate.trim(),
      vin: textOrNull(f.vin)?.toUpperCase() ?? null,
      type: f.type,
      category: f.category || null,
      make: textOrNull(f.make),
      model: textOrNull(f.model),
      variant: textOrNull(f.variant),
      color: textOrNull(f.color),
      modelYear: numberInputValue(f.modelYear),
      firstRegistrationOn: f.firstRegistrationOn || null,
      fuelType: f.fuelType,
      tankCapacityL: this.combustion ? numberInputValue(f.tankCapacityL) : null,
      batteryCapacityKwh: this.chargeable ? numberInputValue(f.batteryCapacityKwh) : null,
      seats: numberInputValue(f.seats),
      grossWeightKg: numberInputValue(f.grossWeightKg),
      co2GKm: numberInputValue(f.co2GKm),
      listPriceGross: numberInputValue(f.listPriceGross),
      currency: f.currency || undefined,
      ownership: f.ownership,
      acquiredOn: f.acquiredOn || null,
      disposedOn: f.disposedOn || null,
      status: f.status,
      defaultDriverUserId: f.defaultDriverUserId || null,
      defaultDriverName: textOrNull(f.defaultDriverName),
      fixedAssetId: f.fixedAssetId || null,
      inventoryWarehouseId: f.inventoryWarehouseId || null,
      insurer: textOrNull(f.insurer),
      insurancePolicyNumber: textOrNull(f.insurancePolicyNumber),
      expenseAccountNumber: textOrNull(f.expenseAccountNumber),
      costCenterId: f.costCenterId || null,
      notes: textOrNull(f.notes),
    };

    if (!vehicle) dto.initialOdometerKm = numberInputValue(f.initialOdometerKm) ?? 0;

    this.submitted.set(true);
    this.facade.mutate(vehicle ? { kind: 'updateVehicle', id: vehicle.id, dto } : { kind: 'createVehicle', dto });
  }
}
