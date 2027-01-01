import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  type VehicleMaintenanceItem,
  type VehicleMaintenanceRecord,
  type VehicleMaintenanceRecordInput,
  VehiclesFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDate, formatBillingMoney } from '@forepath/decabill/frontend/ui-billing-format';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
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

import { CurrencySelectComponent } from '../../shared/currency-select/currency-select.component';
import { VehicleAttachmentsComponent } from '../vehicle-attachments/vehicle-attachments.component';
import { VehicleRecordSelectComponent } from '../vehicle-record-select/vehicle-record-select.component';
import { VehicleSelectComponent } from '../vehicle-select/vehicle-select.component';
import {
  formatKm,
  maintenanceKindLabel,
  maintenanceResultBadge,
  maintenanceResultLabel,
  textOrNull,
  VEHICLE_MAINTENANCE_KINDS,
  VEHICLE_MAINTENANCE_RESULTS,
  vehicleMutationSuccessMessage,
  vehicleToday,
} from '../vehicles-ui';

interface RecordForm {
  vehicleId: string | null;
  kind: string;
  title: string;
  performedOn: string;
  odometerKm: string | number;
  workshop: string;
  result: string;
  costNet: string | number;
  currency: string;
  supplierInvoiceId: string | null;
  nextDueOn: string;
  notes: string;
}

function emptyForm(vehicleId: string | null): RecordForm {
  return {
    vehicleId,
    kind: 'service',
    title: maintenanceKindLabel('service'),
    performedOn: vehicleToday(),
    odometerKm: '',
    workshop: '',
    result: 'done',
    costNet: '',
    currency: 'EUR',
    supplierInvoiceId: null,
    nextDueOn: '',
    notes: '',
  };
}

/**
 * Maintenance record: "Mark done" of a schedule item (moves its next due date / km), a one-off record, or the view of
 * an existing record with its workshop reports / photos.
 */
@Component({
  selector: 'framework-vehicle-maintenance-record-form',
  standalone: true,
  imports: [
    FormsModule,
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
    VehicleRecordSelectComponent,
    VehicleSelectComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './vehicle-maintenance-record-form.component.html',
})
export class VehicleMaintenanceRecordFormComponent {
  readonly open = model(false);
  readonly reportsLabel = $localize`:@@featureVehiclesMaintenance-reports:Reports and photos`;
  /** Swap state shared with the attachments list, whose dialogs swap with this modal. */
  readonly attachmentsSwap: ModalSwapState = { suspended: false };
  /** Schedule item to mark done. */
  readonly item = input<VehicleMaintenanceItem | null>(null);
  /** Existing record to view. */
  readonly record = input<VehicleMaintenanceRecord | null>(null);
  readonly vehicleId = input<string | null>(null);
  readonly readOnly = input(false);

  private readonly facade = inject(VehiclesFacade);
  private readonly notify = inject(NotifyService);

  readonly kinds = VEHICLE_MAINTENANCE_KINDS;
  readonly results = VEHICLE_MAINTENANCE_RESULTS;
  readonly kindLabel = maintenanceKindLabel;
  readonly resultLabel = maintenanceResultLabel;
  readonly resultBadge = maintenanceResultBadge;
  readonly mutating = toSignal(this.facade.mutating$, { initialValue: false });
  readonly mutationError = toSignal(this.facade.mutationError$, { initialValue: null as string | null });
  readonly viewTenantId = toSignal(this.facade.viewTenantId$, { initialValue: null as string | null });
  private readonly lastMutation = toSignal(this.facade.lastMutation$, { initialValue: null });

  readonly title = computed(() => {
    if (this.record()) return this.record()?.title ?? '';

    return this.item()
      ? $localize`:@@featureVehiclesMaintenance-markDoneTitle:Mark maintenance done`
      : $localize`:@@featureVehiclesMaintenance-createRecord:Record maintenance`;
  });
  readonly recordItems = computed<FpcKeyValueItem[]>(() => {
    const r = this.record();

    if (!r) return [];

    return [
      {
        key: 'vehicle',
        label: $localize`:@@featureVehiclesFuel-vehicle:Vehicle`,
        value: r.licensePlate ?? '-',
        mono: true,
      },
      { key: 'kind', label: $localize`:@@featureVehiclesMaintenance-kind:Kind`, value: maintenanceKindLabel(r.kind) },
      {
        key: 'date',
        label: $localize`:@@featureVehiclesMaintenance-performedOn:Performed on`,
        value: formatBillingDate(r.performedOn),
      },
      { key: 'odometer', label: $localize`:@@featureVehiclesFuel-odometer:Odometer`, value: formatKm(r.odometerKm) },
      {
        key: 'workshop',
        label: $localize`:@@featureVehiclesMaintenance-workshop:Workshop / inspector`,
        value: r.workshop ?? '-',
      },
      {
        key: 'cost',
        label: $localize`:@@featureVehiclesMaintenance-costNet:Cost (net)`,
        value: r.costNet === null ? '-' : formatBillingMoney(r.costNet, r.currency),
      },
      {
        key: 'invoice',
        label: $localize`:@@featureVehiclesMaintenance-supplierInvoice:Supplier invoice`,
        value: r.supplierInvoiceNumber ?? '-',
        mono: true,
      },
      { key: 'notes', label: $localize`:@@featureVehiclesFuel-notes:Notes`, value: r.notes ?? '-' },
    ];
  });

  form: RecordForm = emptyForm(null);
  private readonly submitted = signal(false);

  constructor() {
    effect(() => {
      if (this.open()) {
        // Back from the attachments' preview / delete dialog (modal swap): keep the edits in progress.
        if (this.attachmentsSwap.restoring) {
          this.attachmentsSwap.restoring = false;

          return;
        }

        untracked(() => {
          const item = this.item();

          this.facade.clearMutation();
          this.submitted.set(false);
          this.form = emptyForm(item?.vehicleId ?? this.vehicleId());

          if (item) {
            this.form.kind = item.kind;
            this.form.title = item.title;
            this.form.result = item.kind === 'general_inspection' || item.kind === 'emissions_test' ? 'passed' : 'done';
          }
        });
      }
    });

    effect(() => {
      const last = this.lastMutation();

      if (last && (last.kind === 'completeMaintenanceItem' || last.kind === 'createMaintenanceRecord')) {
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
  }

  valid(): boolean {
    const f = this.form;

    if (!f.performedOn) return false;

    return this.item() ? true : Boolean(f.vehicleId && f.kind && f.title.trim());
  }

  submit(): void {
    if (!this.valid()) return;

    const f = this.form;
    const item = this.item();
    const dto: VehicleMaintenanceRecordInput = {
      performedOn: f.performedOn,
      odometerKm: numberInputValue(f.odometerKm),
      workshop: textOrNull(f.workshop),
      result: f.result || null,
      costNet: numberInputValue(f.costNet),
      currency: f.currency || undefined,
      supplierInvoiceId: f.supplierInvoiceId || null,
      notes: textOrNull(f.notes),
    };

    this.submitted.set(true);

    if (item) {
      this.facade.mutate({
        kind: 'completeMaintenanceItem',
        id: item.id,
        dto: { ...dto, nextDueOn: f.nextDueOn || null },
      });
    } else {
      this.facade.mutate({
        kind: 'createMaintenanceRecord',
        dto: { ...dto, vehicleId: f.vehicleId ?? undefined, kind: f.kind, title: f.title.trim() },
      });
    }
  }
}
