import type { NotificationRoute } from './notification-routing.types';

/**
 * The customer's references ("your reference"): purchase order (BT-13, with its order date), contract (BT-12),
 * project (BT-11) and buyer reference (BT-10, overrides the profile value). Carried from offers / checkout through
 * order confirmations, subscriptions, projects and invoices.
 */
export interface CustomerReferences {
  orderReference: string | null;
  /** `YYYY-MM-DD`. */
  orderDate: string | null;
  contractReference: string | null;
  projectReference: string | null;
  buyerReference: string | null;
}

/** Request shape: every field optional; empty / null clears it where the endpoint replaces the set. */
export type CustomerReferencesInput = Partial<CustomerReferences>;

export type CustomerReferenceKind = 'order' | 'contract' | 'project' | 'buyer';

export const CUSTOMER_REFERENCE_KINDS: readonly CustomerReferenceKind[] = ['order', 'contract', 'project', 'buyer'];

/** Same limit as the backend (and the profile buyer reference). */
export const CUSTOMER_REFERENCE_MAX_LENGTH = 64;

/** Accepted reference document types (the backend detects the type from the content). */
export const REFERENCE_DOCUMENT_ACCEPT = 'application/pdf,image/png,image/jpeg,application/xml,text/xml,.xml';

export interface ReferenceDocument {
  id: string;
  ownerType: 'customer_reference' | 'supplier_invoice';
  ownerId: string;
  fileName: string;
  contentType: string;
  byteSize: number;
  caption: string | null;
  uploadedByAdmin: boolean;
  /** False once the reference / supplier invoice is final (archived). */
  deletable: boolean;
  createdAt: string;
}

export interface CustomerReferenceItem {
  id: string;
  userId: string;
  kind: CustomerReferenceKind;
  value: string;
  issuedOn: string | null;
  validUntil: string | null;
  label: string | null;
  /** Route of invoice based emails of documents carrying this reference (null = profile routing applies). */
  notificationRoute: NotificationRoute | null;
  createdByAdmin: boolean;
  /** Used by an accepted offer, a subscription, a project, an article order or an issued invoice. */
  inUse: boolean;
  documents: ReferenceDocument[];
  createdAt: string;
  updatedAt: string;
}

export interface CustomerReferenceListResponse {
  items: CustomerReferenceItem[];
  total: number;
}

export interface CustomerReferenceListParams {
  kind?: CustomerReferenceKind;
  search?: string;
  limit?: number;
  offset?: number;
}

export interface CreateCustomerReferenceDto {
  kind: CustomerReferenceKind;
  value: string;
  issuedOn?: string | null;
  validUntil?: string | null;
  label?: string | null;
  notificationRoute?: NotificationRoute | null;
}

export interface UpdateCustomerReferenceDto {
  issuedOn?: string | null;
  validUntil?: string | null;
  label?: string | null;
  /** `null` clears the route. */
  notificationRoute?: NotificationRoute | null;
}

/** `PUT .../subscriptions/:id/references`. */
export interface UpdateDocumentReferencesDto {
  customerReferences: CustomerReferencesInput;
}
