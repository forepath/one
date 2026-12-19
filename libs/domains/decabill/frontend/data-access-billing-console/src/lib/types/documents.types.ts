/**
 * Documents, templates and building blocks (mirrors the billing manager's `documents` DTOs and definition model).
 *
 * - A document is ONE language: blocks carry plain content (`DocumentDefinition`).
 * - Templates and building blocks hold one variant per language (`DocumentLocalized<T>`); fields and roles are identical
 *   in every variant (validated on publish).
 *
 * Text content is markdown. Inline fields are tokens `[[<type>:<role>:<fieldId>]]` (optional fields end with `?`);
 * variables are `{{customer.company}}` from {@link DOCUMENT_VARIABLES}.
 */

/** Output languages of documents (same list as the billing manager). */
export const DOCUMENT_LANGUAGES = ['en', 'de'] as const;

export type DocumentLanguage = (typeof DOCUMENT_LANGUAGES)[number];

export type DocumentLocalized<T> = Partial<Record<DocumentLanguage, T>>;

export type DocumentFieldType = 'signature' | 'initials' | 'date' | 'location' | 'name' | 'text' | 'checkbox';

export const DOCUMENT_FIELD_TYPES: readonly DocumentFieldType[] = [
  'signature',
  'initials',
  'date',
  'location',
  'name',
  'text',
  'checkbox',
];

export type DocumentBlockType = 'text' | 'building_block' | 'page_break' | 'signature' | 'contract_parties' | 'pdf';

export const DOCUMENT_BLOCK_TYPES: readonly DocumentBlockType[] = [
  'text',
  'building_block',
  'page_break',
  'signature',
  'contract_parties',
  'pdf',
];

/** Variables documents may use (resolved from links, parties and the issuer). */
export const DOCUMENT_VARIABLES = [
  'document.number',
  'document.title',
  'document.date',
  'issuer.name',
  'issuer.address',
  'issuer.vatId',
  'issuer.email',
  'customer.name',
  'customer.company',
  'customer.number',
  'customer.address',
  'customer.email',
  'customer.vatId',
  'offer.number',
  'offer.date',
  'offer.total',
  'subscription.number',
  'subscription.plan',
  'subscription.startDate',
  'order.number',
  'order.date',
  'project.name',
  'project.number',
  'invoice.number',
  'invoice.date',
  'invoice.total',
  'supplier.name',
  'supplier.number',
  'employee.name',
  'employee.number',
  'vehicle.licensePlate',
  'reference.value',
] as const;

export type DocumentVariable = (typeof DOCUMENT_VARIABLES)[number];

/** Role keys and field ids (same patterns as the billing manager). */
export const DOCUMENT_ROLE_KEY_PATTERN = /^[a-z][a-z0-9_]{0,31}$/;
export const DOCUMENT_FIELD_ID_PATTERN = /^[A-Za-z0-9_-]{1,40}$/;
export const DOCUMENT_UPLOAD_MAX_BYTES = 15 * 1024 * 1024;
export const DOCUMENT_MAX_BLOCKS = 200;

/** Signing role of a single-language document. */
export interface DocumentRoleDefinition {
  key: string;
  label: string;
}

/** Signing role of a template / role placeholder of a building block (label per language). */
export interface DocumentLocalizedRole {
  key: string;
  label: DocumentLocalized<string>;
}

/** One field placed on an uploaded PDF page (coordinates normalized to 0..1 of the page, origin top left). */
export interface PdfFieldDefinition {
  id: string;
  type: DocumentFieldType;
  role: string;
  required: boolean;
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export type ContractPartySource =
  | { type: 'role'; role: string }
  | { type: 'issuer' }
  | {
      type: 'custom';
      name: string;
      company?: string;
      addressLines?: string[];
      email?: string;
      note?: string;
    };

export interface ContractPartyEntry {
  id: string;
  label: string;
  source: ContractPartySource;
}

export interface TemplateContractPartyEntry {
  id: string;
  label: DocumentLocalized<string>;
  source: ContractPartySource;
}

/** Blocks of a single-language document. */
export type DocumentBlock =
  | { id: string; type: 'text'; markdown: string }
  | {
      id: string;
      type: 'building_block';
      buildingBlockId: string;
      roleMap: Record<string, string>;
      versionId?: string;
      version?: number;
      markdown?: string;
    }
  | { id: string; type: 'page_break' }
  | { id: string; type: 'signature'; roles: string[] }
  | { id: string; type: 'contract_parties'; title?: string; entries: ContractPartyEntry[] }
  | { id: string; type: 'pdf'; storedFileId: string; pageCount: number; fields: PdfFieldDefinition[] };

export interface DocumentDefinition {
  roles: DocumentRoleDefinition[];
  blocks: DocumentBlock[];
}

/** One uploaded source PDF (per language in templates). */
export interface DocumentPdfFile {
  storedFileId: string;
  pageCount: number;
}

/** Blocks of a multi-language template. */
export type TemplateBlock =
  | { id: string; type: 'text'; markdown: DocumentLocalized<string> }
  | { id: string; type: 'building_block'; buildingBlockId: string; roleMap: Record<string, string> }
  | { id: string; type: 'page_break' }
  | { id: string; type: 'signature'; roles: string[] }
  | {
      id: string;
      type: 'contract_parties';
      title?: DocumentLocalized<string>;
      entries: TemplateContractPartyEntry[];
    }
  | { id: string; type: 'pdf'; files: DocumentLocalized<DocumentPdfFile>; fields: PdfFieldDefinition[] };

export interface TemplateDefinition {
  languages: DocumentLanguage[];
  title: DocumentLocalized<string>;
  roles: DocumentLocalizedRole[];
  blocks: TemplateBlock[];
}

/** Content of a building block: per language a title and markdown (with role placeholder fields). */
export interface BuildingBlockContent {
  languages: DocumentLanguage[];
  title: DocumentLocalized<string>;
  markdown: DocumentLocalized<string>;
  roles: DocumentLocalizedRole[];
}

/** An inline field token found in markdown. */
export interface InlineFieldToken {
  type: DocumentFieldType;
  role: string;
  id: string;
  required: boolean;
}

// --- Building blocks -------------------------------------------------------------------------------------------

export interface CreateDocumentBuildingBlockDto {
  name: string;
  category?: string;
  locked?: boolean;
  content?: BuildingBlockContent;
}

export interface UpdateDocumentBuildingBlockDto {
  name?: string;
  category?: string | null;
  locked?: boolean;
  content?: BuildingBlockContent;
}

export interface DocumentBuildingBlockListItem {
  id: string;
  number: string;
  name: string;
  category: string | null;
  locked: boolean;
  languages: DocumentLanguage[];
  currentVersion: number;
  currentVersionId: string | null;
  hasUnpublishedChanges: boolean;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export interface DocumentBuildingBlockResponse extends DocumentBuildingBlockListItem {
  content: BuildingBlockContent;
  validationErrors: string[];
  publishedContent: BuildingBlockContent | null;
}

export interface PaginatedDocumentBuildingBlocksResponse {
  items: DocumentBuildingBlockListItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface DocumentBuildingBlockVersionResponse {
  id: string;
  blockId: string;
  number: string;
  version: number;
  languages: DocumentLanguage[];
  content: BuildingBlockContent;
  publishedByUserId: string | null;
  publishedAt: string;
}

// --- Templates -------------------------------------------------------------------------------------------------

export interface CreateDocumentTemplateDto {
  name: string;
  description?: string;
  definition?: TemplateDefinition;
}

export interface UpdateDocumentTemplateDto {
  name?: string;
  description?: string | null;
  definition?: TemplateDefinition;
}

export interface DocumentTemplateListItem {
  id: string;
  number: string;
  name: string;
  description: string | null;
  languages: DocumentLanguage[];
  currentVersion: number;
  currentVersionId: string | null;
  publishedLanguages: DocumentLanguage[];
  hasUnpublishedChanges: boolean;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export interface DocumentTemplateResponse extends DocumentTemplateListItem {
  definition: TemplateDefinition;
  validationErrors: string[];
}

export interface PaginatedDocumentTemplatesResponse {
  items: DocumentTemplateListItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface DocumentTemplateVersionArtifact {
  language: DocumentLanguage;
  specimenDocumentId: string;
  specimenStoredFileId: string;
  definitionDocumentId: string;
  definitionStoredFileId: string;
}

export interface DocumentTemplateVersionResponse {
  id: string;
  templateId: string;
  number: string;
  version: number;
  languages: DocumentLanguage[];
  definition: TemplateDefinition;
  buildingBlockVersions: Record<string, string>;
  artifacts: DocumentTemplateVersionArtifact[];
  publishedByUserId: string | null;
  publishedAt: string;
}

/** List query of templates and building blocks. */
export interface DocumentAuthoringListParams {
  limit?: number;
  offset?: number;
  search?: string;
  includeArchived?: boolean;
}

// --- Uploaded source PDFs --------------------------------------------------------------------------------------

/** An existing signature field of an uploaded PDF (normalized), offered as a signature field. */
export interface SuggestedPdfField {
  type: DocumentFieldType;
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
  name: string | null;
}

export interface DocumentSourceUploadResult {
  storedFileId: string;
  pageCount: number;
  fileName: string;
  suggestedFields?: SuggestedPdfField[];
}

// --- Documents (admin) -----------------------------------------------------------------------------------------

export type AdminDocumentStatus =
  | 'draft'
  | 'in_progress'
  | 'completing'
  | 'completed'
  | 'declined'
  | 'voided'
  | 'expired';

export const ADMIN_DOCUMENT_STATUSES: readonly AdminDocumentStatus[] = [
  'draft',
  'in_progress',
  'completing',
  'completed',
  'declined',
  'voided',
  'expired',
];

export type AdminDocumentSource = 'editor' | 'upload' | 'mixed';
export type AdminDocumentPartyKind = 'employee' | 'customer' | 'external';
export type AdminDocumentPartyAction = 'sign' | 'cc';
export type AdminDocumentPartyStatus = 'pending' | 'invited' | 'viewed' | 'signed' | 'declined' | 'replaced';
export type AdminDocumentSignatureMethod = 'electronic' | 'paper';
export type AdminDocumentSignerAuthMethod = 'step_up' | 'email_code' | 'employee_upload';
export type AdminDocumentEventType =
  | 'created'
  | 'updated'
  | 'sent'
  | 'invited'
  | 'reminded'
  | 'viewed'
  | 'code_sent'
  | 'code_verified'
  | 'code_failed'
  | 'signed'
  | 'paper_uploaded'
  | 'declined'
  | 'party_replaced'
  | 'voided'
  | 'expired'
  | 'completed'
  | 'delivered';

/** Objects a document can be linked to (same list as the billing manager). */
export type AdminDocumentLinkType =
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

export const ADMIN_DOCUMENT_LINK_TYPES: readonly AdminDocumentLinkType[] = [
  'customer_profile',
  'supplier_profile',
  'employee_profile',
  'offer',
  'subscription',
  'article_order',
  'shipment',
  'invoice',
  'project',
  'project_ticket',
  'supplier_contract',
  'customer_reference',
  'vehicle',
  'inventory_lending',
];

/** Link types whose targets belong to a customer (the customer is suggested as a party). */
export const ADMIN_DOCUMENT_CUSTOMER_LINK_TYPES: readonly AdminDocumentLinkType[] = [
  'customer_profile',
  'offer',
  'subscription',
  'article_order',
  'invoice',
  'project',
  'project_ticket',
  'shipment',
  'customer_reference',
  'inventory_lending',
];

/** Limits of the document settings (same as the billing manager). */
export const DOCUMENT_MESSAGE_MAX_LENGTH = 2000;
export const DOCUMENT_VOID_REASON_MAX_LENGTH = 1000;
export const DOCUMENT_REMINDER_DAYS_MAX = 90;
export const DOCUMENT_MAX_PARTIES = 20;

/** A party of a draft (employees and customers by `userId`, external parties typed). */
export interface AdminDocumentPartyInput {
  kind: AdminDocumentPartyKind;
  action?: AdminDocumentPartyAction;
  roleKey?: string | null;
  userId?: string;
  name?: string;
  email?: string;
  company?: string;
  addressLines?: string[];
  signingOrder?: number;
}

export interface ReplaceAdminDocumentPartyDto {
  kind: AdminDocumentPartyKind;
  userId?: string;
  name?: string;
  email?: string;
  company?: string;
  addressLines?: string[];
  reason?: string;
}

export interface AdminDocumentLinkInput {
  linkType: AdminDocumentLinkType;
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
  kind: AdminDocumentPartyKind;
  action: AdminDocumentPartyAction;
  userId: string | null;
  name: string;
  email: string;
  company: string | null;
  addressLines: string[] | null;
  signingOrder: number;
  status: AdminDocumentPartyStatus;
  invitedAt: string | null;
  lastRemindedAt: string | null;
  viewedAt: string | null;
  signedAt: string | null;
  declinedAt: string | null;
  declineReason: string | null;
  method: AdminDocumentSignatureMethod | null;
  replacedByPartyId: string | null;
}

/** An area of a field on the content PDF (normalized 0..1, origin top left). */
export interface AdminDocumentFieldArea {
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AdminDocumentField {
  id: string;
  fieldKey: string;
  type: DocumentFieldType;
  roleKey: string;
  required: boolean;
  blockId: string;
  areas: AdminDocumentFieldArea[];
  filled: boolean;
}

export interface AdminDocumentLink {
  id: string;
  linkType: AdminDocumentLinkType;
  targetId: string;
  label: string | null;
  createdAt: string;
}

export interface AdminDocumentEvent {
  id: string;
  type: AdminDocumentEventType;
  partyId: string | null;
  actorUserId: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

export interface AdminDocumentSignatureSummary {
  id: string;
  partyId: string;
  signerName: string;
  method: AdminDocumentSignatureMethod;
  authMethod: AdminDocumentSignerAuthMethod;
  keyFingerprint: string;
  signedAt: string;
}

export interface AdminDocumentListItem {
  id: string;
  number: string;
  title: string;
  language: DocumentLanguage;
  status: AdminDocumentStatus;
  source: AdminDocumentSource;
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
  deliveredVia: 'email' | 'letter' | null;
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
  status?: AdminDocumentStatus;
  search?: string;
  linkType?: AdminDocumentLinkType;
  targetId?: string;
}

/** Channel of the copy of a completed document (spooled). */
export type AdminDocumentDeliveryChannel = 'email' | 'letter';
