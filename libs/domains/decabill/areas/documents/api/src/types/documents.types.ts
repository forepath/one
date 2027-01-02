import type {
  DocumentEventType,
  DocumentFieldType,
  DocumentLinkType,
  DocumentPartyAction,
  DocumentPartyKind,
  DocumentPartyStatus,
  DocumentSignatureMethod,
  DocumentSignerAuthMethod,
  DocumentSource,
  DocumentStatus,
} from '../constants/documents.constants';

import type { DocumentDefinition, DocumentFieldArea, DocumentLanguage } from './document-definition.types';

/** A party of a draft (employees and customers by `userId`, external parties typed). */
export interface AdminDocumentPartyInput {
  kind: DocumentPartyKind;
  action?: DocumentPartyAction;
  roleKey?: string | null;
  userId?: string;
  name?: string;
  email?: string;
  company?: string;
  addressLines?: string[];
  signingOrder?: number;
}

export interface ReplaceAdminDocumentPartyDto {
  kind: DocumentPartyKind;
  userId?: string;
  name?: string;
  email?: string;
  company?: string;
  addressLines?: string[];
  reason?: string;
}

export interface AdminDocumentLinkInput {
  linkType: DocumentLinkType;
  targetId: string;
}

export interface AdminDocumentSettings {
  message?: string | null;
  expiresAt?: string | null;
  reminderFirstDays?: number | null;
  reminderIntervalDays?: number | null;
  allowPaper?: boolean;
  sharedWithCustomer?: boolean;
}

export interface CreateAdminDocumentDto extends AdminDocumentSettings {
  title?: string;
  language?: DocumentLanguage;
  templateVersionId?: string;
  sourceStoredFileId?: string;
  definition?: DocumentDefinition;
  parties?: AdminDocumentPartyInput[];
  links?: AdminDocumentLinkInput[];
}

export interface UpdateAdminDocumentDto extends AdminDocumentSettings {
  title?: string;
  language?: DocumentLanguage;
  definition?: DocumentDefinition;
  parties?: AdminDocumentPartyInput[];
}

/** Unsaved editor state rendered by the preview (not stored). */
export interface PreviewAdminDocumentDto {
  title?: string;
  language?: DocumentLanguage;
  definition?: DocumentDefinition;
}

export interface AdminDocumentParty {
  id: string;
  roleKey: string | null;
  roleLabel: string | null;
  kind: DocumentPartyKind;
  action: DocumentPartyAction;
  userId: string | null;
  name: string;
  email: string;
  company: string | null;
  addressLines: string[] | null;
  signingOrder: number;
  status: DocumentPartyStatus;
  invitedAt: string | null;
  lastRemindedAt: string | null;
  viewedAt: string | null;
  signedAt: string | null;
  declinedAt: string | null;
  declineReason: string | null;
  method: DocumentSignatureMethod | null;
  replacedByPartyId: string | null;
}

export interface AdminDocumentField {
  id: string;
  fieldKey: string;
  type: DocumentFieldType;
  roleKey: string;
  required: boolean;
  blockId: string;
  areas: DocumentFieldArea[];
  filled: boolean;
}

export interface AdminDocumentLink {
  id: string;
  linkType: DocumentLinkType;
  targetId: string;
  label: string | null;
  createdAt: string;
}

export interface AdminDocumentEvent {
  id: string;
  type: DocumentEventType;
  partyId: string | null;
  actorUserId: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

export interface AdminDocumentSignatureSummary {
  id: string;
  partyId: string;
  signerName: string;
  method: DocumentSignatureMethod;
  authMethod: DocumentSignerAuthMethod;
  keyFingerprint: string;
  signedAt: string;
}

export interface AdminDocumentListItem {
  id: string;
  number: string;
  title: string;
  language: DocumentLanguage;
  status: DocumentStatus;
  source: DocumentSource;
  templateId: string | null;
  templateVersionId: string | null;
  customerUserId: string | null;
  partyCounts: { signers: number; signed: number; cc: number };
  sentAt: string | null;
  expiresAt: string | null;
  completedAt: string | null;
  declinedAt: string | null;
  voidedAt: string | null;
  expiredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminDocumentDetail extends AdminDocumentListItem {
  /** Send it back in the header `X-Entry-Version` when saving. Not the number of a published version. */
  entryVersion: string;
  definition: DocumentDefinition;
  frozenDefinition: DocumentDefinition | null;
  message: string | null;
  reminderFirstDays: number | null;
  reminderIntervalDays: number | null;
  nextReminderAt: string | null;
  allowPaper: boolean;
  sharedWithCustomer: boolean;
  contentSha256: string | null;
  contentPageCount: number | null;
  hasContent: boolean;
  hasFinal: boolean;
  finalSha256: string | null;
  voidReason: string | null;
  deliveredAt: string | null;
  deliveredVia: 'email' | 'letter' | 'manual' | null;
  createdByUserId: string | null;
  parties: AdminDocumentParty[];
  fields: AdminDocumentField[];
  links: AdminDocumentLink[];
  events: AdminDocumentEvent[];
  signatures: AdminDocumentSignatureSummary[];
  /** Draft checks (empty when sendable). */
  sendProblems: string[];
  buildingBlocks: Array<{ blockId: string; buildingBlockId: string; version: number | null }>;
}

export interface PaginatedAdminDocumentsResponse {
  items: AdminDocumentListItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface AdminDocumentListParams {
  limit?: number;
  offset?: number;
  status?: DocumentStatus;
  search?: string;
  linkType?: DocumentLinkType;
  targetId?: string;
}

/** Channel of the copy of a completed document (spooled). */
export type AdminDocumentDeliveryChannel = 'email' | 'letter';
