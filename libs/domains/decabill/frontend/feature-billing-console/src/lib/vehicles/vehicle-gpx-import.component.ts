import { ChangeDetectionStrategy, Component, effect, inject, input, model, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { VehiclesFacade } from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { numberInputValue } from '../optional-number-input.util';

import { VehicleRecordSelectComponent } from './vehicle-record-select.component';
import { VehicleSelectComponent } from './vehicle-select.component';
import { textOrNull, tripTypeLabel, VEHICLE_TRIP_TYPES } from './vehicles-ui';

interface GpxForm {
  vehicleId: string | null;
  tripType: string;
  startOdometerKm: string | number;
  endOdometerKm: string | number;
  purpose: string;
  businessPartner: string;
  projectId: string | null;
  driverName: string;
}

function emptyForm(vehicleId: string | null): GpxForm {
  return {
    vehicleId,
    tripType: '',
    startOdometerKm: '',
    endOdometerKm: '',
    purpose: '',
    businessPartner: '',
    projectId: null,
    driverName: '',
  };
}

/**
 * Creates a logbook trip from a GPX file (times, positions and distance from the track). Without a trip type, purpose
 * and business partner the trip stays incomplete until it is classified.
 */
@Component({
  selector: 'framework-vehicle-gpx-import',
  standalone: true,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    VehicleRecordSelectComponent,
    VehicleSelectComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <fpc-modal [(open)]="open" [title]="title" size="lg" data-testid="vehicle-gpx-import-modal">
      @if (mutationError(); as error) {
        <fpc-alert variant="danger" [message]="error" />
      }
      <p class="small text-body-secondary" i18n="@@featureVehiclesGpx-hint">
        The trip takes start, end, positions and distance from the GPX track. Classify it afterwards if trip type,
        purpose or business partner are still missing.
      </p>
      <div class="row g-3 mb-3">
        <div class="col-sm-6">
          <fpc-form-field forId="vehicleGpxVehicle" i18n-label="@@featureVehiclesTrip-vehicle" label="Vehicle" required>
            <framework-vehicle-select
              inputId="vehicleGpxVehicle"
              [(vehicleId)]="form.vehicleId"
              [viewTenantId]="viewTenantId()"
              required
            />
          </fpc-form-field>
        </div>
        <div class="col-sm-6">
          <fpc-form-field forId="vehicleGpxFile" i18n-label="@@featureVehiclesGpx-file" label="GPX file" required>
            <input
              id="vehicleGpxFile"
              type="file"
              class="form-control"
              accept=".gpx,application/gpx+xml"
              (change)="onFileSelected($event)"
              data-testid="vehicle-gpx-file"
            />
          </fpc-form-field>
        </div>
      </div>
      <div class="row g-3 mb-3">
        <div class="col-sm-4">
          <fpc-form-field forId="vehicleGpxType" i18n-label="@@featureVehiclesTrip-type" label="Trip type">
            <fpc-form-control
              controlType="select"
              controlId="vehicleGpxType"
              name="vehicleGpxType"
              [(ngModel)]="form.tripType"
            >
              <option value="" i18n="@@featureVehiclesGpx-typeLater">Classify later</option>
              @for (type of types; track type) {
                <option [value]="type">{{ typeLabel(type) }}</option>
              }
            </fpc-form-control>
          </fpc-form-field>
        </div>
        <div class="col-sm-4">
          <fpc-form-field
            forId="vehicleGpxStartKm"
            i18n-label="@@featureVehiclesTrip-startKm"
            label="Odometer at start (km)"
          >
            <fpc-form-control
              controlId="vehicleGpxStartKm"
              name="vehicleGpxStartKm"
              inputType="number"
              min="0"
              [(ngModel)]="form.startOdometerKm"
            />
          </fpc-form-field>
        </div>
        <div class="col-sm-4">
          <fpc-form-field forId="vehicleGpxEndKm" i18n-label="@@featureVehiclesTrip-endKm" label="Odometer at end (km)">
            <fpc-form-control
              controlId="vehicleGpxEndKm"
              name="vehicleGpxEndKm"
              inputType="number"
              min="0"
              [(ngModel)]="form.endOdometerKm"
            />
          </fpc-form-field>
        </div>
      </div>
      @if (form.tripType !== 'private') {
        <div class="row g-3 mb-3">
          <div class="col-sm-6">
            <fpc-form-field forId="vehicleGpxPurpose" i18n-label="@@featureVehiclesTrip-purpose" label="Purpose">
              <fpc-form-control
                controlId="vehicleGpxPurpose"
                name="vehicleGpxPurpose"
                [maxLength]="512"
                [(ngModel)]="form.purpose"
              />
            </fpc-form-field>
          </div>
          <div class="col-sm-6">
            <fpc-form-field
              forId="vehicleGpxPartner"
              i18n-label="@@featureVehiclesTrip-partner"
              label="Business partner visited"
            >
              <fpc-form-control
                controlId="vehicleGpxPartner"
                name="vehicleGpxPartner"
                [maxLength]="255"
                [(ngModel)]="form.businessPartner"
              />
            </fpc-form-field>
          </div>
        </div>
        @if (form.tripType === 'business' || form.tripType === '') {
          <fpc-form-field forId="vehicleGpxProject" i18n-label="@@featureVehiclesTrip-project" label="Project">
            <framework-vehicle-record-select kind="project" inputId="vehicleGpxProject" [(recordId)]="form.projectId" />
          </fpc-form-field>
        }
      }
      <fpc-form-field forId="vehicleGpxDriver" i18n-label="@@featureVehiclesTrip-driverName" label="Driver name">
        <fpc-form-control
          controlId="vehicleGpxDriver"
          name="vehicleGpxDriver"
          [maxLength]="255"
          [(ngModel)]="form.driverName"
        />
      </fpc-form-field>
      <div *fpcModalFooter class="d-flex justify-content-end gap-2">
        <fpc-button
          variant="primary"
          [disabled]="mutating() || !form.vehicleId || !file()"
          [loading]="mutating()"
          (clicked)="submit()"
          data-testid="vehicle-gpx-submit"
          i18n="@@featureVehiclesGpx-submit"
          >Import</fpc-button
        >
      </div>
    </fpc-modal>
  `,
})
export class VehicleGpxImportComponent {
  readonly open = model(false);
  readonly vehicleId = input<string | null>(null);

  private readonly facade = inject(VehiclesFacade);

  readonly title = $localize`:@@featureVehiclesGpx-title:Import GPX track`;
  readonly types = VEHICLE_TRIP_TYPES;
  readonly typeLabel = tripTypeLabel;
  readonly mutating = toSignal(this.facade.mutating$, { initialValue: false });
  readonly mutationError = toSignal(this.facade.mutationError$, { initialValue: null as string | null });
  readonly viewTenantId = toSignal(this.facade.viewTenantId$, { initialValue: null as string | null });
  private readonly lastMutation = toSignal(this.facade.lastMutation$, { initialValue: null });

  form: GpxForm = emptyForm(null);
  readonly file = signal<File | null>(null);
  private submitted = false;

  constructor() {
    effect(() => {
      if (this.open()) {
        untracked(() => {
          this.facade.clearMutation();
          this.submitted = false;
          this.file.set(null);
          this.form = emptyForm(this.vehicleId());
        });
      }
    });

    effect(() => {
      const last = this.lastMutation();

      if (last?.kind === 'importGpx' && this.submitted) {
        untracked(() => {
          this.submitted = false;
          this.open.set(false);
        });
      }
    });
  }

  onFileSelected(event: Event): void {
    this.file.set((event.target as HTMLInputElement).files?.[0] ?? null);
  }

  submit(): void {
    const file = this.file();
    const f = this.form;

    if (!file || !f.vehicleId) return;

    const isPrivate = f.tripType === 'private';

    this.submitted = true;
    this.facade.mutate({
      kind: 'importGpx',
      file,
      dto: {
        vehicleId: f.vehicleId,
        tripType: f.tripType || undefined,
        startOdometerKm: numberInputValue(f.startOdometerKm) ?? undefined,
        endOdometerKm: numberInputValue(f.endOdometerKm) ?? undefined,
        purpose: isPrivate ? null : textOrNull(f.purpose),
        businessPartner: isPrivate ? null : textOrNull(f.businessPartner),
        projectId: isPrivate || f.tripType === 'commute' ? null : f.projectId,
        driverName: textOrNull(f.driverName),
      },
    });
  }
}
