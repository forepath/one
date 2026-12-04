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
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcKeyValueListComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  type FpcKeyValueItem,
} from '@forepath/shared/frontend/ui-components';

import { formatBillingDate, formatBillingMoney } from '../billing-format';
import { numberInputValue } from '../optional-number-input.util';
import { CurrencySelectComponent } from '../shared/currency-select.component';

import { VehicleAttachmentsComponent } from './vehicle-attachments.component';
import { VehicleRecordSelectComponent } from './vehicle-record-select.component';
import { VehicleSelectComponent } from './vehicle-select.component';
import {
  formatKm,
  maintenanceKindLabel,
  maintenanceResultBadge,
  maintenanceResultLabel,
  textOrNull,
  VEHICLE_MAINTENANCE_KINDS,
  VEHICLE_MAINTENANCE_RESULTS,
  vehicleToday,
} from './vehicles-ui';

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
    FpcKeyValueListComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    VehicleAttachmentsComponent,
    VehicleRecordSelectComponent,
    VehicleSelectComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <fpc-modal [(open)]="open" [title]="title()" size="lg" data-testid="vehicle-maintenance-record-modal">
      @if (mutationError(); as error) {
        <fpc-alert variant="danger" [message]="error" />
      }
      @if (record(); as r) {
        @if (resultBadge(r.result); as badge) {
          <div class="mb-3">
            <fpc-badge [tone]="badge.tone">{{ badge.label }}</fpc-badge>
          </div>
        }
        <fpc-key-value-list [items]="recordItems()" [columns]="2" />
        <h3 class="h6 mt-3" i18n="@@featureVehiclesMaintenance-reports">Reports and photos</h3>
        <framework-vehicle-attachments ownerType="maintenance_record" [ownerId]="r.id" [readOnly]="readOnly()" />
      } @else {
        @if (item(); as i) {
          <p class="small text-body-secondary">
            <span class="font-monospace me-2">{{ i.licensePlate }}</span
            >{{ i.title }}
          </p>
        } @else {
          <div class="row g-3 mb-3">
            <div class="col-sm-6">
              <fpc-form-field
                forId="vehicleRecordVehicle"
                i18n-label="@@featureVehiclesTrip-vehicle"
                label="Vehicle"
                required
              >
                <framework-vehicle-select
                  inputId="vehicleRecordVehicle"
                  [(vehicleId)]="form.vehicleId"
                  [viewTenantId]="viewTenantId()"
                  required
                />
              </fpc-form-field>
            </div>
            <div class="col-sm-6">
              <fpc-form-field
                forId="vehicleRecordKind"
                i18n-label="@@featureVehiclesMaintenance-kind"
                label="Kind"
                required
              >
                <fpc-form-control
                  controlType="select"
                  controlId="vehicleRecordKind"
                  name="vehicleRecordKind"
                  [ngModel]="form.kind"
                  (ngModelChange)="onKindChange($event)"
                >
                  @for (kind of kinds; track kind) {
                    <option [value]="kind">{{ kindLabel(kind) }}</option>
                  }
                </fpc-form-control>
              </fpc-form-field>
            </div>
          </div>
          <fpc-form-field
            forId="vehicleRecordTitle"
            i18n-label="@@featureVehiclesMaintenance-itemTitle"
            label="Title"
            required
          >
            <fpc-form-control
              controlId="vehicleRecordTitle"
              name="vehicleRecordTitle"
              [maxLength]="255"
              [(ngModel)]="form.title"
              required
            />
          </fpc-form-field>
        }
        <div class="row g-3 mb-3">
          <div class="col-sm-4">
            <fpc-form-field
              forId="vehicleRecordDate"
              i18n-label="@@featureVehiclesMaintenance-performedOn"
              label="Performed on"
              required
            >
              <fpc-form-control
                controlId="vehicleRecordDate"
                name="vehicleRecordDate"
                inputType="date"
                [(ngModel)]="form.performedOn"
                required
              />
            </fpc-form-field>
          </div>
          <div class="col-sm-4">
            <fpc-form-field forId="vehicleRecordKm" i18n-label="@@featureVehiclesFuel-odometerKm" label="Odometer (km)">
              <fpc-form-control
                controlId="vehicleRecordKm"
                name="vehicleRecordKm"
                inputType="number"
                min="0"
                [(ngModel)]="form.odometerKm"
              />
            </fpc-form-field>
          </div>
          <div class="col-sm-4">
            <fpc-form-field forId="vehicleRecordResult" i18n-label="@@featureVehiclesMaintenance-result" label="Result">
              <fpc-form-control
                controlType="select"
                controlId="vehicleRecordResult"
                name="vehicleRecordResult"
                [(ngModel)]="form.result"
              >
                @for (result of results; track result) {
                  <option [value]="result">{{ resultLabel(result) }}</option>
                }
              </fpc-form-control>
            </fpc-form-field>
          </div>
        </div>
        <div class="row g-3 mb-3">
          <div class="col-sm-6">
            <fpc-form-field
              forId="vehicleRecordWorkshop"
              i18n-label="@@featureVehiclesMaintenance-workshop"
              label="Workshop / inspector"
            >
              <fpc-form-control
                controlId="vehicleRecordWorkshop"
                name="vehicleRecordWorkshop"
                [maxLength]="255"
                [(ngModel)]="form.workshop"
              />
            </fpc-form-field>
          </div>
          <div class="col-sm-3">
            <fpc-form-field
              forId="vehicleRecordCost"
              i18n-label="@@featureVehiclesMaintenance-costNet"
              label="Cost (net)"
            >
              <fpc-form-control
                controlId="vehicleRecordCost"
                name="vehicleRecordCost"
                inputType="number"
                min="0"
                step="0.01"
                [(ngModel)]="form.costNet"
              />
            </fpc-form-field>
          </div>
          <div class="col-sm-3">
            <fpc-form-field forId="vehicleRecordCurrency" i18n-label="@@featureVehiclesFuel-currency" label="Currency">
              <framework-currency-select inputId="vehicleRecordCurrency" [(currency)]="form.currency" />
            </fpc-form-field>
          </div>
        </div>
        <div class="row g-3 mb-3">
          <div class="col-sm-6">
            <fpc-form-field
              forId="vehicleRecordInvoice"
              i18n-label="@@featureVehiclesMaintenance-supplierInvoice"
              label="Supplier invoice"
              i18n-hint="@@featureVehiclesMaintenance-supplierInvoiceHint"
              hint="The workshop invoice books the cost."
            >
              <framework-vehicle-record-select
                kind="supplierInvoice"
                inputId="vehicleRecordInvoice"
                [(recordId)]="form.supplierInvoiceId"
              />
            </fpc-form-field>
          </div>
          @if (item()) {
            <div class="col-sm-6">
              <fpc-form-field
                forId="vehicleRecordNextDue"
                i18n-label="@@featureVehiclesMaintenance-nextDueOverride"
                label="Next due on (optional)"
                i18n-hint="@@featureVehiclesMaintenance-nextDueOverrideHint"
                hint="Empty: from the interval."
              >
                <fpc-form-control
                  controlId="vehicleRecordNextDue"
                  name="vehicleRecordNextDue"
                  inputType="date"
                  [(ngModel)]="form.nextDueOn"
                />
              </fpc-form-field>
            </div>
          }
        </div>
        <fpc-form-field forId="vehicleRecordNotes" i18n-label="@@featureVehiclesFuel-notes" label="Notes">
          <fpc-form-control
            controlType="textarea"
            controlId="vehicleRecordNotes"
            name="vehicleRecordNotes"
            [(ngModel)]="form.notes"
          />
        </fpc-form-field>
        <div *fpcModalFooter class="d-flex justify-content-end gap-2">
          <fpc-button
            variant="primary"
            [disabled]="mutating() || !valid()"
            [loading]="mutating()"
            (clicked)="submit()"
            data-testid="vehicle-maintenance-record-save"
            i18n="@@featureVehicles-save"
            >Save</fpc-button
          >
        </div>
      }
    </fpc-modal>
  `,
})
export class VehicleMaintenanceRecordFormComponent {
  readonly open = model(false);
  /** Schedule item to mark done. */
  readonly item = input<VehicleMaintenanceItem | null>(null);
  /** Existing record to view. */
  readonly record = input<VehicleMaintenanceRecord | null>(null);
  readonly vehicleId = input<string | null>(null);
  readonly readOnly = input(false);

  private readonly facade = inject(VehiclesFacade);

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
