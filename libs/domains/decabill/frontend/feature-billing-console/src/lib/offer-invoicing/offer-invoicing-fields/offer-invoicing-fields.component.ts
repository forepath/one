import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  OFFER_INVOICE_DELAY_DAYS_MAX,
  OFFER_INVOICE_DELAY_DAYS_MIN,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { FpcFormControlComponent, FpcFormFieldComponent } from '@forepath/shared/frontend/ui-components';

import {
  getOfferInvoiceDelayDaysError,
  getOfferInvoicingModeOptions,
  type OfferInvoicingFormModel,
} from '../offer-invoicing.util';

/**
 * When the one-off positions of an accepted offer are invoiced (on acceptance, after a number of days, or held until
 * issued manually). Mutates the passed form model like the surrounding template-driven forms.
 */
@Component({
  selector: 'framework-offer-invoicing-fields',
  standalone: true,
  imports: [FormsModule, FpcFormFieldComponent, FpcFormControlComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './offer-invoicing-fields.component.html',
})
export class OfferInvoicingFieldsComponent {
  @Input({ required: true }) form!: OfferInvoicingFormModel;
  /** Prefix for control ids (unique per page). */
  @Input() idPrefix = 'offerInvoicing';
  /** Plan lines and lines billed to open positions follow their own billing. */
  @Input() disabled = false;

  readonly modeOptions = getOfferInvoicingModeOptions();
  readonly delayDaysMin = OFFER_INVOICE_DELAY_DAYS_MIN;
  readonly delayDaysMax = OFFER_INVOICE_DELAY_DAYS_MAX;

  /** The days apply to delayed invoicing, and to the default (which may be delayed). */
  get showDelayDays(): boolean {
    return this.form.invoicingMode === '' || this.form.invoicingMode === 'delayed';
  }

  get delayDaysError(): string | null {
    return getOfferInvoiceDelayDaysError(this.form);
  }
}
