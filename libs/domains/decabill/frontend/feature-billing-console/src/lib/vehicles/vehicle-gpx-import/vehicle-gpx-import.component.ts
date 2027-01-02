import { ChangeDetectionStrategy, Component, effect, inject, input, model, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { VehiclesFacade } from '@forepath/decabill/frontend/data-access-billing-console';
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

import { VehicleRecordSelectComponent } from '../vehicle-record-select/vehicle-record-select.component';
import { VehicleSelectComponent } from '../vehicle-select/vehicle-select.component';
import { textOrNull, tripTypeLabel, VEHICLE_TRIP_TYPES, vehicleMutationSuccessMessage } from '../vehicles-ui';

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
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    VehicleRecordSelectComponent,
    VehicleSelectComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './vehicle-gpx-import.component.html',
})
export class VehicleGpxImportComponent {
  readonly open = model(false);
  readonly vehicleId = input<string | null>(null);

  private readonly facade = inject(VehiclesFacade);
  private readonly notify = inject(NotifyService);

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
          this.notify.success(vehicleMutationSuccessMessage(last.kind));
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
