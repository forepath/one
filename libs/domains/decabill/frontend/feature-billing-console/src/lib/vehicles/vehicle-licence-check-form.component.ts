import { ChangeDetectionStrategy, Component, effect, inject, input, model, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { type VehicleDriver, VehiclesFacade } from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { BillingAdminUserSelectComponent } from '../billing-admin-user-select/billing-admin-user-select.component';

import {
  licenceMethodLabel,
  licenceResultLabel,
  textOrNull,
  VEHICLE_LICENCE_METHODS,
  VEHICLE_LICENCE_RESULTS,
  vehicleToday,
} from './vehicles-ui';

interface CheckForm {
  driverUserId: string;
  driverName: string;
  licenceNumber: string;
  licenceClasses: string;
  issuingCountry: string;
  licenceExpiresOn: string;
  checkedOn: string;
  method: string;
  result: string;
  nextCheckDue: string;
  notes: string;
}

/**
 * Records a driving licence check (Führerscheinkontrolle, keeper's duty for company vehicles): who, licence data,
 * method and result; the next check defaults to the configured interval.
 */
@Component({
  selector: 'framework-vehicle-licence-check-form',
  standalone: true,
  imports: [
    FormsModule,
    BillingAdminUserSelectComponent,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <fpc-modal [(open)]="open" [title]="title" size="lg" data-testid="vehicle-licence-check-modal">
      @if (mutationError(); as error) {
        <fpc-alert variant="danger" [message]="error" />
      }
      @if (driver(); as d) {
        <p class="fw-semibold">{{ d.driverName }}</p>
      } @else {
        <div class="row g-3 mb-3">
          <div class="col-sm-6">
            <fpc-form-field
              forId="vehicleCheckUser"
              i18n-label="@@featureVehiclesTrip-driverUser"
              label="Driver (user)"
            >
              <framework-billing-admin-user-select inputId="vehicleCheckUser" [(selectedUserId)]="form.driverUserId" />
            </fpc-form-field>
          </div>
          <div class="col-sm-6">
            <fpc-form-field
              forId="vehicleCheckName"
              i18n-label="@@featureVehiclesTrip-driverName"
              label="Driver name"
              [required]="!form.driverUserId"
            >
              <fpc-form-control
                controlId="vehicleCheckName"
                name="vehicleCheckName"
                [maxLength]="255"
                [(ngModel)]="form.driverName"
              />
            </fpc-form-field>
          </div>
        </div>
      }
      <div class="row g-3 mb-3">
        <div class="col-sm-4">
          <fpc-form-field
            forId="vehicleCheckDate"
            i18n-label="@@featureVehiclesDrivers-checkedOn"
            label="Checked on"
            required
          >
            <fpc-form-control
              controlId="vehicleCheckDate"
              name="vehicleCheckDate"
              inputType="date"
              [(ngModel)]="form.checkedOn"
              required
            />
          </fpc-form-field>
        </div>
        <div class="col-sm-4">
          <fpc-form-field forId="vehicleCheckMethod" i18n-label="@@featureVehiclesDrivers-method" label="Method">
            <fpc-form-control
              controlType="select"
              controlId="vehicleCheckMethod"
              name="vehicleCheckMethod"
              [(ngModel)]="form.method"
            >
              @for (method of methods; track method) {
                <option [value]="method">{{ methodLabel(method) }}</option>
              }
            </fpc-form-control>
          </fpc-form-field>
        </div>
        <div class="col-sm-4">
          <fpc-form-field forId="vehicleCheckResult" i18n-label="@@featureVehiclesDrivers-result" label="Result">
            <fpc-form-control
              controlType="select"
              controlId="vehicleCheckResult"
              name="vehicleCheckResult"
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
        <div class="col-sm-4">
          <fpc-form-field
            forId="vehicleCheckNumber"
            i18n-label="@@featureVehiclesDrivers-licenceNumber"
            label="Licence number"
          >
            <fpc-form-control
              controlId="vehicleCheckNumber"
              name="vehicleCheckNumber"
              [maxLength]="64"
              [(ngModel)]="form.licenceNumber"
            />
          </fpc-form-field>
        </div>
        <div class="col-sm-4">
          <fpc-form-field
            forId="vehicleCheckClasses"
            i18n-label="@@featureVehiclesDrivers-classes"
            label="Licence classes"
            i18n-hint="@@featureVehiclesDrivers-classesHint"
            hint="For example B, BE, C1"
          >
            <fpc-form-control
              controlId="vehicleCheckClasses"
              name="vehicleCheckClasses"
              [maxLength]="64"
              [(ngModel)]="form.licenceClasses"
            />
          </fpc-form-field>
        </div>
        <div class="col-sm-4">
          <fpc-form-field
            forId="vehicleCheckCountry"
            i18n-label="@@featureVehiclesDrivers-country"
            label="Issuing country"
            i18n-hint="@@featureVehiclesDrivers-countryHint"
            hint="ISO code, e.g. DE"
          >
            <fpc-form-control
              controlId="vehicleCheckCountry"
              name="vehicleCheckCountry"
              [maxLength]="2"
              [(ngModel)]="form.issuingCountry"
            />
          </fpc-form-field>
        </div>
      </div>
      <div class="row g-3 mb-3">
        <div class="col-sm-6">
          <fpc-form-field
            forId="vehicleCheckExpires"
            i18n-label="@@featureVehiclesDrivers-expires"
            label="Licence valid until"
          >
            <fpc-form-control
              controlId="vehicleCheckExpires"
              name="vehicleCheckExpires"
              inputType="date"
              [(ngModel)]="form.licenceExpiresOn"
            />
          </fpc-form-field>
        </div>
        <div class="col-sm-6">
          <fpc-form-field
            forId="vehicleCheckNext"
            i18n-label="@@featureVehiclesDrivers-nextCheck"
            label="Next check due"
            i18n-hint="@@featureVehiclesDrivers-nextCheckHint"
            hint="Empty: from the configured check interval."
          >
            <fpc-form-control
              controlId="vehicleCheckNext"
              name="vehicleCheckNext"
              inputType="date"
              [(ngModel)]="form.nextCheckDue"
            />
          </fpc-form-field>
        </div>
      </div>
      <fpc-form-field forId="vehicleCheckNotes" i18n-label="@@featureVehiclesFuel-notes" label="Notes">
        <fpc-form-control
          controlType="textarea"
          controlId="vehicleCheckNotes"
          name="vehicleCheckNotes"
          [(ngModel)]="form.notes"
        />
      </fpc-form-field>
      <div *fpcModalFooter class="d-flex justify-content-end gap-2">
        <fpc-button
          variant="primary"
          [disabled]="mutating() || !valid()"
          [loading]="mutating()"
          (clicked)="submit()"
          data-testid="vehicle-licence-check-save"
          i18n="@@featureVehicles-save"
          >Save</fpc-button
        >
      </div>
    </fpc-modal>
  `,
})
export class VehicleLicenceCheckFormComponent {
  readonly open = model(false);
  /** Known driver (from the drivers list); `null` = new driver. */
  readonly driver = input<VehicleDriver | null>(null);

  private readonly facade = inject(VehiclesFacade);

  readonly title = $localize`:@@featureVehiclesDrivers-recordCheck:Record licence check`;
  readonly methods = VEHICLE_LICENCE_METHODS;
  readonly results = VEHICLE_LICENCE_RESULTS;
  readonly methodLabel = licenceMethodLabel;
  readonly resultLabel = licenceResultLabel;
  readonly mutating = toSignal(this.facade.mutating$, { initialValue: false });
  readonly mutationError = toSignal(this.facade.mutationError$, { initialValue: null as string | null });
  private readonly lastMutation = toSignal(this.facade.lastMutation$, { initialValue: null });

  form: CheckForm = this.emptyForm(null);
  private readonly submitted = signal(false);

  constructor() {
    effect(() => {
      if (this.open()) {
        untracked(() => {
          this.facade.clearMutation();
          this.submitted.set(false);
          this.form = this.emptyForm(this.driver());
        });
      }
    });

    effect(() => {
      const last = this.lastMutation();

      if (last?.kind === 'createLicenceCheck') {
        untracked(() => {
          if (this.submitted()) {
            this.submitted.set(false);
            this.open.set(false);
          }
        });
      }
    });
  }

  valid(): boolean {
    const f = this.form;

    return Boolean(f.checkedOn && (this.driver() || f.driverUserId || f.driverName.trim()));
  }

  submit(): void {
    if (!this.valid()) return;

    const f = this.form;
    const driver = this.driver();

    this.submitted.set(true);
    this.facade.mutate({
      kind: 'createLicenceCheck',
      dto: {
        driverUserId: driver ? driver.driverUserId : f.driverUserId || null,
        driverName: driver ? driver.driverName : textOrNull(f.driverName),
        licenceNumber: textOrNull(f.licenceNumber),
        licenceClasses: textOrNull(f.licenceClasses),
        issuingCountry: textOrNull(f.issuingCountry)?.toUpperCase() ?? null,
        licenceExpiresOn: f.licenceExpiresOn || null,
        checkedOn: f.checkedOn,
        method: f.method,
        result: f.result,
        nextCheckDue: f.nextCheckDue || null,
        notes: textOrNull(f.notes),
      },
    });
  }

  private emptyForm(driver: VehicleDriver | null): CheckForm {
    return {
      driverUserId: driver?.driverUserId ?? '',
      driverName: driver?.driverName ?? '',
      licenceNumber: '',
      licenceClasses: driver?.licenceClasses ?? '',
      issuingCountry: '',
      licenceExpiresOn: driver?.licenceExpiresOn ?? '',
      checkedOn: vehicleToday(),
      method: 'visual',
      result: 'valid',
      nextCheckDue: '',
      notes: '',
    };
  }
}
