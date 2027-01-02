import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { OutputLanguageFieldComponent } from '@forepath/decabill/frontend/ui-address-form';
import { CurrencySelectComponent } from '@forepath/decabill/frontend/ui-currency';
import { COUNTRIES, CurrencyPricesDirective } from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcInputGroupComponent,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';

import type { EmployeeProfileForm, EmployeeRateForm } from '../../types/profile-forms.types';

/** Fields of an employee with the internal hourly rate, for a new one and for changes. */
@Component({
  selector: 'decabill-employee-profile-fields',
  imports: [
    CurrencyPricesDirective,
    CurrencySelectComponent,
    FormsModule,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcInputGroupComponent,
    FpcItemCardComponent,
    OutputLanguageFieldComponent,
  ],
  templateUrl: './employee-profile-fields.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  host: { class: 'd-block' },
})
export class EmployeeProfileFieldsComponent {
  readonly form = input.required<EmployeeProfileForm>();
  readonly rate = input.required<EmployeeRateForm>();
  /** Keeps the ids of the fields apart: `create` or `edit`. */
  readonly prefix = input.required<'create' | 'edit'>();

  protected readonly countryOptions = inject(COUNTRIES);
}
