import { ChangeDetectionStrategy, Component, effect, input, model, output, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

/**
 * Void with a reason (logbook trips, fuel entries): the entry stays in the records, marked void with the reason, and
 * is never deleted.
 */
@Component({
  selector: 'framework-vehicle-void-dialog',
  standalone: true,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <fpc-modal [(open)]="open" [title]="title()" accent="danger" data-testid="vehicle-void-dialog">
      @if (error(); as message) {
        <fpc-alert variant="danger" [message]="message" />
      }
      @if (message()) {
        <p class="small text-body-secondary">{{ message() }}</p>
      }
      <fpc-form-field forId="vehicleVoidReason" i18n-label="@@featureVehiclesVoid-reason" label="Reason" required>
        <fpc-form-control
          controlId="vehicleVoidReason"
          name="vehicleVoidReason"
          [maxLength]="512"
          [(ngModel)]="reason"
          required
          data-testid="vehicle-void-reason"
        />
      </fpc-form-field>
      <div *fpcModalFooter class="d-flex justify-content-end gap-2">
        <fpc-button
          variant="danger"
          [disabled]="busy() || !reason.trim()"
          [loading]="busy()"
          (clicked)="confirmed.emit(reason.trim())"
          data-testid="vehicle-void-confirm"
          i18n="@@featureVehiclesVoid-confirm"
          >Void</fpc-button
        >
      </div>
    </fpc-modal>
  `,
})
export class VehicleVoidDialogComponent {
  readonly open = model(false);
  readonly title = input('');
  readonly message = input<string | null>(null);
  readonly busy = input(false);
  readonly error = input<string | null>(null);
  readonly confirmed = output<string>();

  reason = '';

  constructor() {
    effect(() => {
      if (this.open()) untracked(() => (this.reason = ''));
    });
  }
}
