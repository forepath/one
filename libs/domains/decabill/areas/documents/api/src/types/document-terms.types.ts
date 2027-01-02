import type { DeliveryTermsCode } from '../constants/document-terms.constants';

/** Persisted document-terms columns (service plans, offers, invoices). `null` means "inherit". */
export interface DocumentTermsFields {
  paymentDueDays?: number | null;
  deliveryTermsCode?: DeliveryTermsCode | string | null;
  deliveryTermsPlace?: string | null;
  deliveryTermsText?: string | null;
}

/** Columns written by the API (normalized; code is always a known value or null). */
export interface DocumentTermsColumns {
  paymentDueDays: number | null;
  deliveryTermsCode: DeliveryTermsCode | null;
  deliveryTermsPlace: string | null;
  deliveryTermsText: string | null;
}

export interface DeliveryTerms {
  code: DeliveryTermsCode;
  /** Named place for Incoterms rules; always null for `CUSTOM`. */
  place: string | null;
  /** Free text for `CUSTOM`; always null for Incoterms rules. */
  text: string | null;
}

/** One layer of the terms cascade (document → service plan → global default). `null`/`undefined` inherit. */
export interface DocumentTermsLayer {
  paymentDueDays?: number | null;
  deliveryTerms?: DeliveryTerms | null;
}

export interface ResolvedDocumentTerms {
  paymentDueDays: number;
  deliveryTerms: DeliveryTerms | null;
}

/** Terms of a document after plan and default were asked. Payment terms are always set. */
export interface EffectiveDocumentTerms extends DocumentTermsColumns {
  paymentDueDays: number;
}

/** What people enter. An empty code inherits. */
export type DeliveryTermsInput = Pick<
  DocumentTermsFields,
  'deliveryTermsCode' | 'deliveryTermsPlace' | 'deliveryTermsText'
>;

/** Fields of a request. `null` inherits, a missing field leaves the stored value. */
export type DocumentTermsInput = Partial<DocumentTermsColumns>;
