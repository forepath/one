import type { Translate } from '@forepath/shared/backend';

import { CUSTOMER_REFERENCE_MAX_LENGTH, CustomerReferenceKind } from '../constants/customer-reference.constants';
import type { ReferenceDocumentResponseDto } from '../dto/customer-reference.dto';
import type { ReferenceDocumentEntity } from '../entities/reference-document.entity';

/**
 * Snapshot of the customer's references on one business document (offer / order confirmation, cart, article order,
 * subscription, project, open position, invoice). The same five columns exist on every one of them; the values are
 * frozen when the document is (offer acceptance, invoice issuance) so printed documents never change afterwards.
 */
export interface CustomerReferenceSnapshot {
  /** Purchase order reference (BT-13). */
  customerOrderReference?: string | null;
  /** Date of the customer's order (`YYYY-MM-DD`; printed only, travels with the order reference). */
  customerOrderDate?: string | null;
  /** Contract reference (BT-12). */
  customerContractReference?: string | null;
  /** Project reference (BT-11). */
  customerProjectReference?: string | null;
  /** Buyer reference (BT-10) of this document; overrides the customer profile value. */
  buyerReference?: string | null;
}

/** API shape of the snapshot (request and response). */
export interface CustomerReferencesPayload {
  orderReference?: string | null;
  orderDate?: string | null;
  contractReference?: string | null;
  projectReference?: string | null;
  buyerReference?: string | null;
}

export const EMPTY_CUSTOMER_REFERENCES: Required<CustomerReferenceSnapshot> = Object.freeze({
  customerOrderReference: null,
  customerOrderDate: null,
  customerContractReference: null,
  customerProjectReference: null,
  buyerReference: null,
}) as Required<CustomerReferenceSnapshot>;

// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Trimmed single-line reference value (control characters removed, whitespace collapsed); null when empty. */
export function normalizeCustomerReference(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }

  const normalized = value.replace(CONTROL_CHARACTERS, ' ').replace(/\s+/g, ' ').trim();

  return normalized ? normalized.slice(0, CUSTOMER_REFERENCE_MAX_LENGTH) : null;
}

/** Calendar date `YYYY-MM-DD` (also accepts ISO timestamps / Date objects); null when empty or invalid. */
export function normalizeCustomerReferenceDate(value: unknown): string | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  }

  if (typeof value !== 'string' || !value.trim()) {
    return null;
  }

  const candidate = value.trim().slice(0, 10);
  const match = ISO_DATE.exec(candidate);

  if (!match) {
    return null;
  }

  const date = new Date(`${candidate}T00:00:00Z`);

  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === candidate ? candidate : null;
}

/** The five snapshot fields of an entity / partial (normalized; missing fields are null). */
export function pickCustomerReferences(
  source: CustomerReferenceSnapshot | null | undefined,
): Required<CustomerReferenceSnapshot> {
  if (!source) {
    return { ...EMPTY_CUSTOMER_REFERENCES };
  }

  const customerOrderReference = normalizeCustomerReference(source.customerOrderReference);

  return {
    customerOrderReference,
    // The order date belongs to its order reference.
    customerOrderDate: customerOrderReference ? normalizeCustomerReferenceDate(source.customerOrderDate) : null,
    customerContractReference: normalizeCustomerReference(source.customerContractReference),
    customerProjectReference: normalizeCustomerReference(source.customerProjectReference),
    buyerReference: normalizeCustomerReference(source.buyerReference),
  };
}

/**
 * Resolves the references of a document from layers, most specific first (e.g. the document itself, its subscription,
 * the customer profile's standing order reference): every field takes the first non-empty value; the order date comes
 * from the layer that supplied the order reference.
 */
export function mergeCustomerReferences(
  ...layers: Array<CustomerReferenceSnapshot | null | undefined>
): Required<CustomerReferenceSnapshot> {
  const picked = layers.map((layer) => pickCustomerReferences(layer));
  const orderLayer = picked.find((layer) => layer.customerOrderReference);

  return {
    customerOrderReference: orderLayer?.customerOrderReference ?? null,
    customerOrderDate: orderLayer?.customerOrderDate ?? null,
    customerContractReference:
      picked.find((layer) => layer.customerContractReference)?.customerContractReference ?? null,
    customerProjectReference: picked.find((layer) => layer.customerProjectReference)?.customerProjectReference ?? null,
    buyerReference: picked.find((layer) => layer.buyerReference)?.buyerReference ?? null,
  };
}

export function hasCustomerReferences(source: CustomerReferenceSnapshot | null | undefined): boolean {
  const picked = pickCustomerReferences(source);

  return Boolean(
    picked.customerOrderReference ||
      picked.customerContractReference ||
      picked.customerProjectReference ||
      picked.buyerReference,
  );
}

/**
 * Grouping key of a reference set (case-insensitive values): documents with different keys are never combined on
 * one invoice (an invoice carries exactly one order / contract / project / buyer reference).
 */
export function customerReferenceGroupKey(source: CustomerReferenceSnapshot | null | undefined): string {
  const picked = pickCustomerReferences(source);

  return [
    picked.customerOrderReference,
    picked.customerContractReference,
    picked.customerProjectReference,
    picked.buyerReference,
  ]
    .map((value) => (value ?? '').toLocaleLowerCase('en'))
    .join('\u0000');
}

/** Request payload → snapshot columns (normalized). */
export function customerReferencesFromPayload(
  payload: CustomerReferencesPayload | null | undefined,
): Required<CustomerReferenceSnapshot> {
  return pickCustomerReferences(
    payload
      ? {
          customerOrderReference: payload.orderReference,
          customerOrderDate: payload.orderDate,
          customerContractReference: payload.contractReference,
          customerProjectReference: payload.projectReference,
          buyerReference: payload.buyerReference,
        }
      : null,
  );
}

/** Snapshot columns → API payload; null when the document carries no reference. */
export function toCustomerReferencesPayload(
  source: CustomerReferenceSnapshot | null | undefined,
): Required<CustomerReferencesPayload> | null {
  if (!hasCustomerReferences(source)) {
    return null;
  }

  const picked = pickCustomerReferences(source);

  return {
    orderReference: picked.customerOrderReference,
    orderDate: picked.customerOrderDate,
    contractReference: picked.customerContractReference,
    projectReference: picked.customerProjectReference,
    buyerReference: picked.buyerReference,
  };
}

/** (kind, value) pairs of a snapshot (for the registry and document lookups). */
export function customerReferenceEntries(
  source: CustomerReferenceSnapshot | null | undefined,
): Array<{ kind: CustomerReferenceKind; value: string; issuedOn: string | null }> {
  const picked = pickCustomerReferences(source);
  const entries: Array<{ kind: CustomerReferenceKind; value: string; issuedOn: string | null }> = [];

  if (picked.customerOrderReference) {
    entries.push({
      kind: CustomerReferenceKind.ORDER,
      value: picked.customerOrderReference,
      issuedOn: picked.customerOrderDate,
    });
  }

  if (picked.customerContractReference) {
    entries.push({ kind: CustomerReferenceKind.CONTRACT, value: picked.customerContractReference, issuedOn: null });
  }

  if (picked.customerProjectReference) {
    entries.push({ kind: CustomerReferenceKind.PROJECT, value: picked.customerProjectReference, issuedOn: null });
  }

  if (picked.buyerReference) {
    entries.push({ kind: CustomerReferenceKind.BUYER, value: picked.buyerReference, issuedOn: null });
  }

  return entries;
}

/** Snapshot column holding the value of a kind. */
export const CUSTOMER_REFERENCE_COLUMN_BY_KIND: Readonly<Record<CustomerReferenceKind, string>> = {
  [CustomerReferenceKind.ORDER]: 'customer_order_reference',
  [CustomerReferenceKind.CONTRACT]: 'customer_contract_reference',
  [CustomerReferenceKind.PROJECT]: 'customer_project_reference',
  [CustomerReferenceKind.BUYER]: 'buyer_reference',
};

const REFERENCE_LABELS = {
  customerOrder: 'Your reference',
  customerOrderDate: 'Your order of',
  contract: 'Contract',
  project: 'Project reference',
  buyer: 'Buyer reference',
} as const;

/**
 * Printable rows ("Your reference", ...) of a snapshot for PDFs, emails and cover pages. `profileBuyerReference` is
 * the customer profile's BT-10 value used when the document has no override.
 */
export function customerReferenceDisplayRows(
  source: CustomerReferenceSnapshot | null | undefined,
  options: {
    profileBuyerReference?: string | null;
    formatDate?: (isoDate: string) => string;
    /** Labels in the document language (`terms.reference.*`); English without. */
    translate?: Translate;
  } = {},
): Array<{ label: string; value: string }> {
  const picked = pickCustomerReferences(source);
  const formatDate = options.formatDate ?? ((isoDate: string) => isoDate);
  const label = (key: keyof typeof REFERENCE_LABELS) =>
    options.translate ? options.translate(`terms.reference.${key}`) : REFERENCE_LABELS[key];
  const rows: Array<{ label: string; value: string }> = [];

  if (picked.customerOrderReference) {
    rows.push({ label: label('customerOrder'), value: picked.customerOrderReference });
  }

  if (picked.customerOrderDate) {
    rows.push({ label: label('customerOrderDate'), value: formatDate(picked.customerOrderDate) });
  }

  if (picked.customerContractReference) {
    rows.push({ label: label('contract'), value: picked.customerContractReference });
  }

  if (picked.customerProjectReference) {
    rows.push({ label: label('project'), value: picked.customerProjectReference });
  }

  const buyerReference = picked.buyerReference ?? normalizeCustomerReference(options.profileBuyerReference);

  if (buyerReference) {
    rows.push({ label: label('buyer'), value: buyerReference });
  }

  return rows;
}

export function mapReferenceDocument(row: ReferenceDocumentEntity, deletable: boolean): ReferenceDocumentResponseDto {
  return {
    id: row.id,
    ownerType: row.ownerType,
    ownerId: row.ownerId,
    fileName: row.fileName,
    contentType: row.contentType,
    byteSize: Number(row.byteSize),
    caption: row.caption ?? null,
    uploadedByAdmin: row.uploadedByAdmin,
    deletable,
    createdAt: row.createdAt,
  };
}
