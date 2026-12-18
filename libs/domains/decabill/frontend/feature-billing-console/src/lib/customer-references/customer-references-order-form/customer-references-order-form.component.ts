import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import {
  type CustomerReferenceScope,
  REFERENCE_DOCUMENT_ACCEPT,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { FpcFormControlComponent, FpcFormFieldComponent } from '@forepath/shared/frontend/ui-components';

import { CustomerReferencesFieldsComponent } from '../customer-references-fields/customer-references-fields.component';
import { type CustomerReferencesForm, emptyCustomerReferencesForm } from '../customer-references.util';

/**
 * References given with an order (offer acceptance): the reference fields plus an optional document backing the
 * order reference (signed purchase order), stored in the customer's reference registry.
 */
@Component({
  selector: 'framework-customer-references-order-form',
  standalone: true,
  imports: [CustomerReferencesFieldsComponent, FpcFormFieldComponent, FpcFormControlComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './customer-references-order-form.component.html',
})
export class CustomerReferencesOrderFormComponent {
  readonly prefix = input('orderReferences');
  readonly requireOrderReference = input(false);
  readonly suggestionScope = input<CustomerReferenceScope | null>(null);
  readonly disabled = input(false);

  readonly value = model<CustomerReferencesForm>(emptyCustomerReferencesForm());
  readonly file = model<File | null>(null);

  readonly accept = REFERENCE_DOCUMENT_ACCEPT;
}
