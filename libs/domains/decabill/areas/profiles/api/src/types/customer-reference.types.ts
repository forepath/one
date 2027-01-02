import { type NotificationRoute } from '@decabill/notifications-api';

import type { CustomerReferenceKind } from '../constants/customer-reference.constants';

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

/** One reference with its kind. */
export interface CustomerReferenceValue {
  kind: CustomerReferenceKind;
  value: string;
}

/** Who registers or changes a reference: the customer, or staff for them. */
export interface CustomerReferenceActor {
  userId?: string | null;
  isAdmin: boolean;
}

/** A file that belongs to a reference, for example the signed order. */
export interface CustomerReferenceFile<Time = string> {
  id: string;
  ownerType: 'customer_reference';
  ownerId: string;
  fileName: string;
  contentType: string;
  byteSize: number;
  caption: string | null;
  uploadedByAdmin: boolean;
  /** No final document uses the reference. */
  deletable: boolean;
  createdAt: Time;
}

export interface CustomerReferenceItem<Time = string> {
  id: string;
  userId: string;
  kind: CustomerReferenceKind;
  value: string;
  issuedOn: string | null;
  validUntil: string | null;
  label: string | null;
  /** Where emails about invoices with this reference go. `null` is the way of the profile. */
  notificationRoute: NotificationRoute | null;
  createdByAdmin: boolean;
  /** An order or a final document uses it. */
  inUse: boolean;
  documents: CustomerReferenceFile<Time>[];
  /** Send it as `X-Entry-Version` with a change, so that nothing of somebody else is overwritten. */
  version: string;
  createdAt: Time;
  updatedAt: Time;
}

export interface CustomerReferenceList<Time = string> {
  items: CustomerReferenceItem<Time>[];
  total: number;
}
