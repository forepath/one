/**
 * Documents of the signed-in customer (`/documents`) and the admin list of documents linked to one object (Documents
 * sections on offers, subscriptions, profiles ...). Mirrors the billing manager's `document` DTOs.
 */
import type {
  DocumentSigningDocumentStatus,
  DocumentSigningPartyKind,
  DocumentSigningPartyStatus,
} from './document-signing.types';

export type CustomerDocumentPartyAction = 'sign' | 'cc';

/** The viewing customer's own party. */
export interface CustomerDocumentOwnParty {
  id: string;
  roleKey: string | null;
  action: CustomerDocumentPartyAction;
  status: DocumentSigningPartyStatus;
  /** Invited (or viewed) and the document is in progress: the signing page is available. */
  canSign: boolean;
}

export interface CustomerDocumentListItem {
  id: string;
  number: string;
  title: string;
  language: string;
  status: DocumentSigningDocumentStatus;
  sentAt: string | null;
  expiresAt: string | null;
  completedAt: string | null;
  hasFinal: boolean;
  myParty: CustomerDocumentOwnParty | null;
}

export interface CustomerDocumentParty {
  id: string;
  roleKey: string | null;
  roleLabel: string | null;
  kind: DocumentSigningPartyKind;
  action: CustomerDocumentPartyAction;
  name: string;
  company: string | null;
  status: DocumentSigningPartyStatus;
  signedAt: string | null;
}

export interface CustomerDocumentDetail extends CustomerDocumentListItem {
  message: string | null;
  allowPaper: boolean;
  contentPageCount: number | null;
  hasContent: boolean;
  parties: CustomerDocumentParty[];
}

export interface PaginatedCustomerDocuments {
  items: CustomerDocumentListItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface CustomerDocumentListParams {
  limit?: number;
  offset?: number;
  status?: DocumentSigningDocumentStatus;
  search?: string;
}

/** Objects a document can be linked to (same list as the billing manager). */
export type DocumentLinkTargetType =
  | 'customer_profile'
  | 'supplier_profile'
  | 'employee_profile'
  | 'offer'
  | 'subscription'
  | 'article_order'
  | 'shipment'
  | 'invoice'
  | 'project'
  | 'project_ticket'
  | 'supplier_contract'
  | 'customer_reference'
  | 'vehicle'
  | 'inventory_lending';

/** Row of the admin documents list (subset used by the Documents sections). */
export interface LinkedDocumentListItem {
  id: string;
  number: string;
  title: string;
  language: string;
  status: DocumentSigningDocumentStatus;
  partyCounts: { signers: number; signed: number; cc: number };
  sentAt: string | null;
  expiresAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedLinkedDocuments {
  items: LinkedDocumentListItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface LinkedDocumentListParams {
  limit?: number;
  offset?: number;
  search?: string;
}
