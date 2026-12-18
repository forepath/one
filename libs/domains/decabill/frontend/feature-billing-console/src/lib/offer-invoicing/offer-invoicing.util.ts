import {
  OFFER_INVOICE_DELAY_DAYS_MAX,
  OFFER_INVOICE_DELAY_DAYS_MIN,
  type EffectiveOfferInvoicing,
  type OfferInvoicingMode,
} from '@forepath/decabill/frontend/data-access-billing-console';

/** Invoicing of an offer draft in the editor: empty mode / days inherit the global default. */
export interface OfferInvoicingFormModel {
  invoicingMode: OfferInvoicingMode | '';
  invoiceDelayDays: number | null;
}

export function emptyOfferInvoicingForm(): OfferInvoicingFormModel {
  return { invoicingMode: '', invoiceDelayDays: null };
}

export function offerInvoicingFormFromOffer(offer: {
  invoicingMode?: OfferInvoicingMode | null;
  invoiceDelayDays?: number | null;
}): OfferInvoicingFormModel {
  return { invoicingMode: offer.invoicingMode ?? '', invoiceDelayDays: offer.invoiceDelayDays ?? null };
}

/** Request fields (null = global default). Days are only sent for (possibly) delayed invoicing. */
export function offerInvoicingFormToDto(form: OfferInvoicingFormModel): {
  invoicingMode: OfferInvoicingMode | null;
  invoiceDelayDays: number | null;
} {
  const mode = form.invoicingMode || null;
  const days = form.invoiceDelayDays;
  const usesDays = mode === null || mode === 'delayed';

  return {
    invoicingMode: mode,
    invoiceDelayDays: usesDays && days != null && `${days}` !== '' ? Number(days) : null,
  };
}

export function getOfferInvoiceDelayDaysError(form: OfferInvoicingFormModel): string | null {
  const raw = form.invoiceDelayDays;

  if (raw == null || `${raw}` === '') {
    return null;
  }

  const days = Number(raw);

  if (!Number.isInteger(days) || days < OFFER_INVOICE_DELAY_DAYS_MIN || days > OFFER_INVOICE_DELAY_DAYS_MAX) {
    return $localize`:@@featureOfferInvoicing-delayDaysError:Enter a whole number of days between ${OFFER_INVOICE_DELAY_DAYS_MIN}:min: and ${OFFER_INVOICE_DELAY_DAYS_MAX}:max:.`;
  }

  return null;
}

export function getOfferInvoicingModeOptions(): Array<{ value: OfferInvoicingMode; label: string }> {
  return [
    { value: 'immediate', label: $localize`:@@featureOfferInvoicing-modeImmediate:On acceptance` },
    { value: 'delayed', label: $localize`:@@featureOfferInvoicing-modeDelayed:A number of days after fulfillment` },
    { value: 'manual', label: $localize`:@@featureOfferInvoicing-modeManual:Held until issued manually` },
  ];
}

/** How the one-off positions of an offer are invoiced, for previews and the customer view. */
export function formatOfferInvoicing(invoicing: EffectiveOfferInvoicing | null | undefined): string {
  if (!invoicing) {
    return '';
  }

  switch (invoicing.mode) {
    case 'delayed':
      return $localize`:@@featureOfferInvoicing-summaryDelayed:Invoiced ${invoicing.delayDays}:days: days after fulfillment`;
    case 'manual':
      return $localize`:@@featureOfferInvoicing-summaryManual:Invoiced separately once provided`;
    default:
      return $localize`:@@featureOfferInvoicing-summaryImmediate:Invoiced on acceptance`;
  }
}
