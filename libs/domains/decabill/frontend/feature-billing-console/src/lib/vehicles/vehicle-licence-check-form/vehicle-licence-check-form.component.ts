import { ChangeDetectionStrategy, Component, effect, inject, input, model, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { type VehicleDriver, VehiclesFacade } from '@forepath/decabill/frontend/data-access-billing-console';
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

import { BillingAdminUserSelectComponent } from '../../billing-admin-user-select/billing-admin-user-select.component';
import {
  licenceMethodLabel,
  licenceResultLabel,
  textOrNull,
  VEHICLE_LICENCE_METHODS,
  VEHICLE_LICENCE_RESULTS,
  vehicleMutationSuccessMessage,
  vehicleToday,
} from '../vehicles-ui';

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
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './vehicle-licence-check-form.component.html',
})
export class VehicleLicenceCheckFormComponent {
  readonly open = model(false);
  /** Known driver (from the drivers list); `null` = new driver. */
  readonly driver = input<VehicleDriver | null>(null);

  private readonly facade = inject(VehiclesFacade);
  private readonly notify = inject(NotifyService);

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
            this.notify.success(vehicleMutationSuccessMessage(last.kind));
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
