/**
 * Delivery terms printed on invoices / offers and embedded in the e-invoice XML.
 * The eleven Incoterms® 2020 rules plus `CUSTOM` for free-text terms (digital goods and services, where Incoterms do
 * not apply).
 */
export const DeliveryTermsCode = {
  EXW: 'EXW',
  FCA: 'FCA',
  CPT: 'CPT',
  CIP: 'CIP',
  DAP: 'DAP',
  DPU: 'DPU',
  DDP: 'DDP',
  FAS: 'FAS',
  FOB: 'FOB',
  CFR: 'CFR',
  CIF: 'CIF',
  CUSTOM: 'CUSTOM',
} as const;

export type DeliveryTermsCode = (typeof DeliveryTermsCode)[keyof typeof DeliveryTermsCode];

/** Incoterms® 2020 rules in the order of the ICC publication (any mode of transport first, then sea and inland waterway). */
export const INCOTERMS_2020_CODES: readonly Exclude<DeliveryTermsCode, 'CUSTOM'>[] = [
  'EXW',
  'FCA',
  'CPT',
  'CIP',
  'DAP',
  'DPU',
  'DDP',
  'FAS',
  'FOB',
  'CFR',
  'CIF',
];

/** Named place for an Incoterms rule (e.g. "Berlin, Germany"). */
export const DELIVERY_TERMS_PLACE_MAX_LENGTH = 255;

/** Free-text delivery terms (`CUSTOM`). */
export const DELIVERY_TERMS_TEXT_MAX_LENGTH = 1000;

/** Upper bound for "payable within N days" (payment terms). */
export const PAYMENT_DUE_DAYS_MAX = 365;

/** Fallback when neither document, service plan nor `BILLING_DEFAULT_PAYMENT_DUE_DAYS` set payment terms. */
export const PAYMENT_DUE_DAYS_FALLBACK = 14;
