import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CUSTOMER_REFERENCE_MAX_LENGTH } from '@forepath/decabill/frontend/data-access-billing-console';
import { FpcFormControlComponent, FpcFormFieldComponent } from '@forepath/shared/frontend/ui-components';

/** Our references on a supplier invoice: our purchase order (BT-13) with its date and the buyer reference (BT-10). */
@Component({
  selector: 'framework-supplier-order-references-fields',
  standalone: true,
  imports: [FormsModule, FpcFormFieldComponent, FpcFormControlComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './supplier-order-references-fields.component.html',
})
export class SupplierOrderReferencesFieldsComponent {
  readonly prefix = input('supplierRefs');
  readonly orderReference = model<string | null>('');
  readonly orderDate = model<string | null>('');
  readonly buyerReference = model<string | null>('');

  readonly maxLength = CUSTOMER_REFERENCE_MAX_LENGTH;
}
