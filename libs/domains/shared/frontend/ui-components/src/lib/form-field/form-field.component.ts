import { booleanAttribute, ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { FpcLabelComponent, FpcLabelSize } from '../label/label.component';
import { FpcFormTextDirective } from '../truncate-title/form-text.directive';

/**
 * Label + control + hint/error wrapper. The control is projected as default content; hint and
 * error can be supplied either as plain strings or as richer projected content via the
 * `[fpcFormFieldHint]` and `[fpcFormFieldError]` attribute slots.
 */
@Component({
  selector: 'fpc-form-field',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcLabelComponent, FpcFormTextDirective],
  host: { class: 'fpc-form-field' },
  templateUrl: './form-field.component.html',
  styleUrl: './form-field.component.scss',
})
export class FpcFormFieldComponent {
  readonly label = input<string | null>(null);
  /** Id of the projected control; wired to the label's `for` attribute. */
  readonly forId = input<string | null>(null);
  readonly required = input(false, { transform: booleanAttribute });
  readonly hint = input<string | null>(null);
  readonly error = input<string | null>(null);
  /** Tier of the projected control, for the label's text size; defaults to `FPC_CONTROL_SIZE` like the control. */
  readonly size = input<FpcLabelSize | undefined>(undefined);

  /** Convenience id consumers can point `aria-describedby` at. */
  protected readonly hintId = computed(() => (this.forId() ? `${this.forId()}-hint` : null));
  protected readonly errorId = computed(() => (this.forId() ? `${this.forId()}-error` : null));
}
