import type {
  DocumentPartyAction,
  DocumentPartyKind,
  DocumentPartyStatus,
  DocumentStatus,
} from '../constants/documents.constants';

/** The viewing customer's own party. */
export interface CustomerDocumentOwnParty {
  id: string;
  roleKey: string | null;
  action: DocumentPartyAction;
  status: DocumentPartyStatus;
  /** Invited (or viewed) and the document is in progress: the signing page is available. */
  canSign: boolean;
}

export interface CustomerDocumentListItem {
  id: string;
  number: string;
  title: string;
  language: string;
  status: DocumentStatus;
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
  kind: DocumentPartyKind;
  action: DocumentPartyAction;
  name: string;
  company: string | null;
  status: DocumentPartyStatus;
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
  status?: DocumentStatus;
  search?: string;
}

/** Row of the admin documents list (subset used by the Documents sections). */
export interface LinkedDocumentListItem {
  id: string;
  number: string;
  title: string;
  language: string;
  status: DocumentStatus;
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
