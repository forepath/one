import type { CustomerReferenceSnapshot } from '../types/customer-reference.types';

/**
 * What a customer calls an order. The references are printed on documents and are part of electronic invoices
 * (EN 16931).
 */
export const CustomerReferenceKind = {
  /** Purchase order (BT-13). Its date is only printed. */
  ORDER: 'order',
  /** Contract (BT-12). */
  CONTRACT: 'contract',
  /** Project (BT-11). */
  PROJECT: 'project',
  /** Buyer reference (BT-10), for example the Leitweg-ID. Wins over the one of the profile. */
  BUYER: 'buyer',
} as const;

export type CustomerReferenceKind = (typeof CustomerReferenceKind)[keyof typeof CustomerReferenceKind];

export const CUSTOMER_REFERENCE_KINDS: readonly CustomerReferenceKind[] = Object.values(CustomerReferenceKind);

export const CUSTOMER_REFERENCE_MAX_LENGTH = 64;
export const CUSTOMER_REFERENCE_LABEL_MAX_LENGTH = 255;

/** Limits what a customer account can store. */
export const CUSTOMER_REFERENCE_MAX_PER_CUSTOMER = 1000;

/** Column of a kind in the tables of documents. */
export const CUSTOMER_REFERENCE_COLUMN_BY_KIND: Readonly<Record<CustomerReferenceKind, string>> = {
  order: 'customer_order_reference',
  contract: 'customer_contract_reference',
  project: 'customer_project_reference',
  buyer: 'buyer_reference',
};

export const EMPTY_CUSTOMER_REFERENCES: Required<CustomerReferenceSnapshot> = Object.freeze({
  customerOrderReference: null,
  customerOrderDate: null,
  customerContractReference: null,
  customerProjectReference: null,
  buyerReference: null,
}) as Required<CustomerReferenceSnapshot>;
