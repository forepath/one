import {
  DELIVERY_TERMS_PLACE_MAX_LENGTH,
  DELIVERY_TERMS_TEXT_MAX_LENGTH,
  type DeliveryTermsCode,
  PAYMENT_DUE_DAYS_MAX,
} from '../constants/document-terms.constants';
import type { DocumentTermsFormModel } from '../types/document-terms-form.types';
import type { DocumentTermsInput } from '../types/document-terms.types';

export function isIncotermCode(
  code: DeliveryTermsCode | '' | null | undefined,
): code is Exclude<DeliveryTermsCode, 'CUSTOM'> {
  return code != null && code !== '' && code !== 'CUSTOM';
}

export function emptyDocumentTermsForm(): DocumentTermsFormModel {
  return { paymentDueDays: '', deliveryTermsCode: '', deliveryTermsPlace: '', deliveryTermsText: '' };
}

export function documentTermsFormFromTerms(terms: DocumentTermsInput | null | undefined): DocumentTermsFormModel {
  const code = terms?.deliveryTermsCode ?? '';

  return {
    paymentDueDays: terms?.paymentDueDays ?? '',
    deliveryTermsCode: code,
    deliveryTermsPlace: isIncotermCode(code) ? (terms?.deliveryTermsPlace ?? '') : '',
    deliveryTermsText: code === 'CUSTOM' ? (terms?.deliveryTermsText ?? '') : '',
  };
}

/** Parses the payment-days field; `null` = inherit, `NaN` = invalid. */
export function parsePaymentDueDays(raw: string | number | null | undefined): number | null {
  if (raw == null || String(raw).trim() === '') {
    return null;
  }

  const value = String(raw).trim();

  if (!/^\d+$/.test(value)) {
    return Number.NaN;
  }

  const parsed = Number(value);

  return parsed > PAYMENT_DUE_DAYS_MAX ? Number.NaN : parsed;
}

/** Request payload: every field is sent (`null` clears an override / inherits). */
export function documentTermsFormToInput(form: DocumentTermsFormModel): Required<DocumentTermsInput> {
  const code = form.deliveryTermsCode || null;
  const paymentDueDays = parsePaymentDueDays(form.paymentDueDays);

  return {
    paymentDueDays: paymentDueDays == null || Number.isNaN(paymentDueDays) ? null : paymentDueDays,
    deliveryTermsCode: code,
    deliveryTermsPlace: isIncotermCode(code) ? form.deliveryTermsPlace.trim() || null : null,
    deliveryTermsText: code === 'CUSTOM' ? form.deliveryTermsText.trim() || null : null,
  };
}

/** `CUSTOM` needs a text that fits the limit. */
export function isDeliveryTermsTextValid(form: DocumentTermsFormModel): boolean {
  const { length } = form.deliveryTermsText.trim();

  return form.deliveryTermsCode !== 'CUSTOM' || (length > 0 && length <= DELIVERY_TERMS_TEXT_MAX_LENGTH);
}

export function isDeliveryTermsPlaceValid(form: DocumentTermsFormModel): boolean {
  return (
    !isIncotermCode(form.deliveryTermsCode) || form.deliveryTermsPlace.trim().length <= DELIVERY_TERMS_PLACE_MAX_LENGTH
  );
}

export function isDocumentTermsFormValid(form: DocumentTermsFormModel, includePaymentTerms = true): boolean {
  return (
    (!includePaymentTerms || !Number.isNaN(parsePaymentDueDays(form.paymentDueDays))) &&
    isDeliveryTermsTextValid(form) &&
    isDeliveryTermsPlaceValid(form)
  );
}
