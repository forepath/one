import {
  DELIVERY_TERMS_PLACE_MAX_LENGTH,
  DELIVERY_TERMS_TEXT_MAX_LENGTH,
  type DeliveryTermsCode,
  type DocumentTermsColumns,
  type DocumentTermsFormModel,
  INCOTERMS_2020_CODES,
  isIncotermCode,
  parsePaymentDueDays,
  PAYMENT_DUE_DAYS_MAX,
} from '@decabill/documents-api';

import type { DeliveryTermsOption } from '../types/delivery-terms-option.types';

export function getIncotermName(code: Exclude<DeliveryTermsCode, 'CUSTOM'>): string {
  switch (code) {
    case 'EXW':
      return $localize`:@@documents-terms-incotermExw:Ex Works`;
    case 'FCA':
      return $localize`:@@documents-terms-incotermFca:Free Carrier`;
    case 'CPT':
      return $localize`:@@documents-terms-incotermCpt:Carriage Paid To`;
    case 'CIP':
      return $localize`:@@documents-terms-incotermCip:Carriage and Insurance Paid To`;
    case 'DAP':
      return $localize`:@@documents-terms-incotermDap:Delivered at Place`;
    case 'DPU':
      return $localize`:@@documents-terms-incotermDpu:Delivered at Place Unloaded`;
    case 'DDP':
      return $localize`:@@documents-terms-incotermDdp:Delivered Duty Paid`;
    case 'FAS':
      return $localize`:@@documents-terms-incotermFas:Free Alongside Ship`;
    case 'FOB':
      return $localize`:@@documents-terms-incotermFob:Free on Board`;
    case 'CFR':
      return $localize`:@@documents-terms-incotermCfr:Cost and Freight`;
    case 'CIF':
      return $localize`:@@documents-terms-incotermCif:Cost, Insurance and Freight`;
  }
}

/** Incoterms® 2020 rules followed by the manual (free-text) option. */
export function getDeliveryTermsOptions(): DeliveryTermsOption[] {
  return [
    ...INCOTERMS_2020_CODES.map((code) => ({ value: code, label: `${code} – ${getIncotermName(code)}` })),
    { value: 'CUSTOM', label: $localize`:@@documents-terms-customOption:Manual (free text)` },
  ];
}

/** "Payable within 14 days of the invoice date" / "Payable immediately"; undefined when unset. */
export function formatPaymentTermsLabel(paymentDueDays: number | null | undefined): string | undefined {
  if (paymentDueDays == null) {
    return undefined;
  }

  if (paymentDueDays === 0) {
    return $localize`:@@documents-terms-payableImmediately:Payable immediately`;
  }

  if (paymentDueDays === 1) {
    return $localize`:@@documents-terms-payableWithinOneDay:Payable within 1 day of the invoice date`;
  }

  return $localize`:@@documents-terms-payableWithinDays:Payable within ${paymentDueDays}:days: days of the invoice date`;
}

/** "DAP – Delivered at Place, Berlin (Incoterms® 2020)" or the custom text; undefined when unset. */
export function formatDeliveryTermsLabel(
  terms:
    | Pick<DocumentTermsColumns, 'deliveryTermsCode' | 'deliveryTermsPlace' | 'deliveryTermsText'>
    | null
    | undefined,
): string | undefined {
  const code = terms?.deliveryTermsCode;

  if (!code) {
    return undefined;
  }

  if (code === 'CUSTOM') {
    return terms?.deliveryTermsText?.trim() || undefined;
  }

  if (!INCOTERMS_2020_CODES.includes(code)) {
    return undefined;
  }

  const place = terms?.deliveryTermsPlace?.trim();
  const rule = `${code} – ${getIncotermName(code)}${place ? `, ${place}` : ''}`;

  return $localize`:@@documents-terms-incotermsLabel:${rule}:rule: (Incoterms® 2020)`;
}

export function getPaymentDueDaysError(form: DocumentTermsFormModel): string | null {
  return Number.isNaN(parsePaymentDueDays(form.paymentDueDays))
    ? $localize`:@@documents-terms-paymentDueDaysInvalid:Use 0–${PAYMENT_DUE_DAYS_MAX}:max: days.`
    : null;
}

export function getDeliveryTermsTextError(form: DocumentTermsFormModel): string | null {
  if (form.deliveryTermsCode !== 'CUSTOM') {
    return null;
  }

  const text = form.deliveryTermsText.trim();

  if (!text) {
    return $localize`:@@documents-terms-customTextRequired:Enter the delivery terms.`;
  }

  return text.length > DELIVERY_TERMS_TEXT_MAX_LENGTH
    ? $localize`:@@documents-terms-customTextTooLong:Use at most ${DELIVERY_TERMS_TEXT_MAX_LENGTH}:max: characters.`
    : null;
}

export function getDeliveryTermsPlaceError(form: DocumentTermsFormModel): string | null {
  return isIncotermCode(form.deliveryTermsCode) &&
    form.deliveryTermsPlace.trim().length > DELIVERY_TERMS_PLACE_MAX_LENGTH
    ? $localize`:@@documents-terms-placeTooLong:Use at most ${DELIVERY_TERMS_PLACE_MAX_LENGTH}:max: characters.`
    : null;
}
