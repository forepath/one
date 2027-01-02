import { ChangeDetectionStrategy, Component, effect, inject, input, model, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  type VehicleMaintenanceItem,
  type VehicleMaintenanceItemInput,
  VehiclesFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormCheckComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import { numberInputValue } from '@forepath/shared/frontend/util-number-input';

import { VehicleSelectComponent } from '../vehicle-select/vehicle-select.component';
import {
  maintenanceKindLabel,
  textOrNull,
  VEHICLE_MAINTENANCE_KINDS,
  vehicleMutationSuccessMessage,
} from '../vehicles-ui';

interface ItemForm {
  vehicleId: string | null;
  kind: string;
  title: string;
  intervalMonths: string | number;
  intervalKm: string | number;
  nextDueOn: string;
  nextDueKm: string | number;
  leadDays: string | number;
  leadKm: string | number;
  active: boolean;
  notes: string;
}

/** Default intervals of the common inspections (Germany): general inspection 24 months, UVV 12 months. */
const KIND_DEFAULTS: Record<string, { months?: number; km?: number }> = {
  general_inspection: { months: 24 },
  emissions_test: { months: 24 },
  safety_inspection: { months: 12 },
  service: { months: 12, km: 30000 },
  oil_change: { months: 12, km: 15000 },
  tachograph: { months: 24 },
  accident_prevention: { months: 12 },
  first_aid_kit: { months: 12 },
};

function emptyForm(vehicleId: string | null): ItemForm {
  return {
    vehicleId,
    kind: 'general_inspection',
    title: maintenanceKindLabel('general_inspection'),
    intervalMonths: 24,
    intervalKm: '',
    nextDueOn: '',
    nextDueKm: '',
    leadDays: 30,
    leadKm: 1000,
    active: true,
    notes: '',
  };
}

/** Create / edit a maintenance schedule item (inspection, service, tyres …: interval in months and / or km). */
@Component({
  selector: 'framework-vehicle-maintenance-item-form',
  standalone: true,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    VehicleSelectComponent,
    FpcFormCheckComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './vehicle-maintenance-item-form.component.html',
})
export class VehicleMaintenanceItemFormComponent {
  readonly open = model(false);
  readonly item = input<VehicleMaintenanceItem | null>(null);
  readonly vehicleId = input<string | null>(null);

  private readonly facade = inject(VehiclesFacade);
  private readonly notify = inject(NotifyService);

  readonly createTitle = $localize`:@@featureVehiclesMaintenance-createItem:New maintenance item`;
  readonly editTitle = $localize`:@@featureVehiclesMaintenance-editItem:Edit maintenance item`;
  readonly kinds = VEHICLE_MAINTENANCE_KINDS;
  readonly kindLabel = maintenanceKindLabel;
  readonly mutating = toSignal(this.facade.mutating$, { initialValue: false });
  readonly mutationError = toSignal(this.facade.mutationError$, { initialValue: null as string | null });
  readonly viewTenantId = toSignal(this.facade.viewTenantId$, { initialValue: null as string | null });
  private readonly lastMutation = toSignal(this.facade.lastMutation$, { initialValue: null });

  form: ItemForm = emptyForm(null);
  private readonly submitted = signal(false);

  constructor() {
    effect(() => {
      if (this.open()) {
        untracked(() => {
          const item = this.item();

          this.facade.clearMutation();
          this.submitted.set(false);
          this.form = item
            ? {
                vehicleId: item.vehicleId,
                kind: item.kind,
                title: item.title,
                intervalMonths: item.intervalMonths ?? '',
                intervalKm: item.intervalKm ?? '',
                nextDueOn: item.nextDueOn ?? '',
                nextDueKm: item.nextDueKm ?? '',
                leadDays: item.leadDays,
                leadKm: item.leadKm,
                active: item.active,
                notes: item.notes ?? '',
              }
            : emptyForm(this.vehicleId());
        });
      }
    });

    effect(() => {
      const last = this.lastMutation();

      if (last && (last.kind === 'createMaintenanceItem' || last.kind === 'updateMaintenanceItem')) {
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

  onKindChange(kind: string): void {
    const previousDefault = maintenanceKindLabel(this.form.kind);

    this.form.kind = kind;

    if (!this.form.title.trim() || this.form.title === previousDefault) this.form.title = maintenanceKindLabel(kind);

    if (!this.item()) {
      const defaults = KIND_DEFAULTS[kind] ?? {};

      this.form.intervalMonths = defaults.months ?? '';
      this.form.intervalKm = defaults.km ?? '';
    }
  }

  valid(): boolean {
    return Boolean(this.form.vehicleId && this.form.kind && this.form.title.trim());
  }

  submit(): void {
    if (!this.valid()) return;

    const f = this.form;
    const item = this.item();
    const dto: VehicleMaintenanceItemInput = {
      kind: f.kind,
      title: f.title.trim(),
      intervalMonths: numberInputValue(f.intervalMonths),
      intervalKm: numberInputValue(f.intervalKm),
      nextDueOn: f.nextDueOn || null,
      nextDueKm: numberInputValue(f.nextDueKm),
      leadDays: numberInputValue(f.leadDays) ?? undefined,
      leadKm: numberInputValue(f.leadKm) ?? undefined,
      active: f.active,
      notes: textOrNull(f.notes),
    };

    this.submitted.set(true);
    this.facade.mutate(
      item
        ? { kind: 'updateMaintenanceItem', id: item.id, dto }
        : { kind: 'createMaintenanceItem', dto: { ...dto, vehicleId: f.vehicleId ?? undefined } },
    );
  }
}
