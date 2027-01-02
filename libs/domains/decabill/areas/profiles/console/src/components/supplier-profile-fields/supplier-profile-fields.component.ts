import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CONSOLE_CAPABILITIES, COUNTRIES } from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcInputGroupComponent,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';

import { getVatIdValidationStatusIconClass, getVatIdValidationStatusLabel } from '../../labels/profile-states.labels';
import type { SupplierProfileForm } from '../../types/profile-forms.types';

/** Fields of a supplier, for a new one and for changes. */
@Component({
  selector: 'decabill-supplier-profile-fields',
  imports: [FormsModule, FpcFormControlComponent, FpcFormFieldComponent, FpcInputGroupComponent, FpcItemCardComponent],
  templateUrl: './supplier-profile-fields.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  host: { class: 'd-block' },
})
export class SupplierProfileFieldsComponent {
  readonly form = input.required<SupplierProfileForm>();
  /** Keeps the ids of the fields apart: `create` or `edit`. */
  readonly prefix = input.required<'create' | 'edit'>();

  protected readonly countryOptions = inject(COUNTRIES);
  /** Only accounting knows accounts for expenses. */
  protected readonly isAccountingEnabled = inject(CONSOLE_CAPABILITIES).isAccountingEnabled;
  protected readonly vatIconClass = getVatIdValidationStatusIconClass;
  protected readonly vatLabel = getVatIdValidationStatusLabel;
}
