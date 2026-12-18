import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CUSTOMER_REFERENCE_MAX_LENGTH } from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcFormCheckComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
} from '@forepath/shared/frontend/ui-components';

/**
 * Order reference settings of a customer profile: a standing order reference (e.g. a framework purchase order used
 * on documents without an order reference of their own) and "every order needs an order reference".
 */
@Component({
  selector: 'framework-standing-reference-fields',
  standalone: true,
  imports: [FormsModule, FpcFormCheckComponent, FpcFormControlComponent, FpcFormFieldComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './standing-reference-fields.component.html',
})
export class StandingReferenceFieldsComponent {
  readonly prefix = input('profile');
  readonly disabled = input(false);
  readonly standingOrderReference = model<string | null | undefined>(null);
  readonly orderReferenceRequired = model<boolean | undefined>(false);

  readonly maxLength = CUSTOMER_REFERENCE_MAX_LENGTH;
}
