import { ChangeDetectionStrategy, Component, inject, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { NotificationRoutingForm } from '@decabill/notifications-api';
import { OutputLanguageFieldComponent } from '@forepath/decabill/frontend/ui-address-form';
import { formatBillingDate } from '@forepath/decabill/frontend/ui-billing-format';
import {
  CONSOLE_CAPABILITIES,
  COUNTRIES,
  NotificationRoutingDirective,
} from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcCollapsibleCardComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcInputGroupComponent,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';

import { getVatIdValidationStatusIconClass, getVatIdValidationStatusLabel } from '../../labels/profile-states.labels';
import type { CustomerProfileForm } from '../../types/profile-forms.types';
import { isEinvoiceEndpointValid } from '../../utils/einvoice-settings.utils';
import { DeliveryPreferenceFieldComponent } from '../delivery-preference-field/delivery-preference-field.component';
import { EinvoiceSettingsFieldsComponent } from '../einvoice-settings-fields/einvoice-settings-fields.component';
import { StandingReferenceFieldsComponent } from '../standing-reference-fields/standing-reference-fields.component';

/** Fields of a customer, for a new one and for changes. */
@Component({
  selector: 'decabill-customer-profile-fields',
  imports: [
    DeliveryPreferenceFieldComponent,
    EinvoiceSettingsFieldsComponent,
    FormsModule,
    FpcCollapsibleCardComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcInputGroupComponent,
    FpcItemCardComponent,
    NotificationRoutingDirective,
    OutputLanguageFieldComponent,
    StandingReferenceFieldsComponent,
  ],
  templateUrl: './customer-profile-fields.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  host: { class: 'd-block' },
})
export class CustomerProfileFieldsComponent {
  private readonly capabilities = inject(CONSOLE_CAPABILITIES);

  /** The fields write into it, so the page always knows what was typed. */
  readonly form = input.required<CustomerProfileForm>();
  /** Keeps the ids of the fields apart: `create` or `edit`. */
  readonly prefix = input.required<'create' | 'edit'>();
  readonly routing = model.required<NotificationRoutingForm>();

  protected readonly countryOptions = inject(COUNTRIES);
  protected readonly einvoiceFormats = this.capabilities.einvoiceFormats;
  protected readonly einvoiceDefaultFormat = this.capabilities.einvoiceDefaultFormat;
  /** Letters can be chosen once a provider for post is set up. */
  protected readonly isPostalAvailable = this.capabilities.isPostalDeliveryAvailable;
  protected readonly isEndpointValid = isEinvoiceEndpointValid;
  protected readonly vatIconClass = getVatIdValidationStatusIconClass;
  protected readonly vatLabel = getVatIdValidationStatusLabel;
  protected readonly formatDate = formatBillingDate;
}
