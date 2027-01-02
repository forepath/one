import { booleanAttribute, ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FpcFormControlComponent, FpcFormFieldComponent } from '@forepath/shared/frontend/ui-components';

import type { AddressCountry, AddressValue } from '../types/address.types';
import { expectedPostalCode } from '../utils/address.utils';

/**
 * Fields of an address: street, postal code, city, region and country. Name, company and VAT id stay with the form
 * around it, because they differ. Use {@link isAddressComplete} to know if it can be saved.
 */
@Component({
  selector: 'decabill-address-form',
  standalone: true,
  imports: [FormsModule, FpcFormControlComponent, FpcFormFieldComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'd-block' },
  templateUrl: './address-form.component.html',
})
export class AddressFormComponent {
  readonly value = model.required<AddressValue>();
  readonly countries = input.required<readonly AddressCountry[]>();
  /** Start of the ids of the fields: `customer` gives `customerPostalCode`. */
  readonly idPrefix = input.required<string>();
  readonly disabled = input(false, { transform: booleanAttribute });
  /** Street, postal code, city and country must be filled in. */
  readonly required = input(false, { transform: booleanAttribute });

  protected readonly postalCodeHint = computed(() => {
    const example = expectedPostalCode(this.value());

    return example
      ? $localize`:@@addressForm-postalCodeHint:This does not look like a postal code of this country, for example ${example}:example:.`
      : null;
  });

  protected patch(change: Partial<AddressValue>): void {
    this.value.update((value) => ({ ...value, ...change }));
  }
}
