import { ChangeDetectionStrategy, Component, effect, input, model, output, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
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
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './vehicle-void-dialog.component.html',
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
