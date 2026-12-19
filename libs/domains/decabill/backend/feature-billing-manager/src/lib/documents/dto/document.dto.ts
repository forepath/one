import { OUTPUT_LANGUAGES, type OutputLanguage } from '@forepath/shared/backend';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import type { DocumentDeliveryChannel } from '../../constants/document-delivery.constants';
import {
  DOCUMENT_MAX_LINKS,
  DOCUMENT_MAX_PARTIES,
  DOCUMENT_ROLE_KEY_PATTERN,
  DOCUMENT_TITLE_MAX_LENGTH,
  DocumentLinkType,
  DocumentPartyAction,
  DocumentPartyKind,
  type DocumentEventType,
  type DocumentFieldType,
  type DocumentPartyStatus,
  type DocumentSignatureMethod,
  type DocumentSignerAuthMethod,
  type DocumentSource,
  type DocumentStatus,
} from '../constants/document.constants';
import type { DocumentFieldArea } from '../entities/document-field.entity';
import type { DocumentDefinition } from '../utils/document-definition.types';

/** Longest message to the signers (invitation email). */
export const DOCUMENT_MESSAGE_MAX_LENGTH = 2000;
export const DOCUMENT_VOID_REASON_MAX_LENGTH = 1000;
/** Reminder day limits (first reminder after / interval). */
export const DOCUMENT_REMINDER_DAYS_MAX = 90;
/** Longest expiry from now. */
export const DOCUMENT_EXPIRY_DAYS_MAX = 365;
const ADDRESS_LINE_MAX_LENGTH = 200;
const MAX_ADDRESS_LINES = 6;

/**
 * One party of a draft. Employees (admin / manager accounts) and customers (accounts with a customer profile) are
 * referenced by `userId`; name, email, company and address come from their profile (typed values override name /
 * company / address only for display in the contract parties block). External parties are typed (`name` + `email`).
 * Signers have a `roleKey` of the definition; copy recipients (`action: cc`) have none.
 */
export class DocumentPartyInputDto {
  @IsEnum(DocumentPartyKind)
  kind!: DocumentPartyKind;

  @IsOptional()
  @IsEnum(DocumentPartyAction)
  action?: DocumentPartyAction;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @Matches(DOCUMENT_ROLE_KEY_PATTERN)
  roleKey?: string | null;

  @IsOptional()
  @IsUUID()
  userId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  company?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_ADDRESS_LINES)
  @IsString({ each: true })
  @MaxLength(ADDRESS_LINE_MAX_LENGTH, { each: true })
  addressLines?: string[];

  /** Same number = parallel; higher numbers are invited after the lower ones signed (default 1). */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(DOCUMENT_MAX_PARTIES)
  signingOrder?: number;
}

/** Replacement of an unsigned party: same role and signing order, another person. */
export class ReplaceDocumentPartyDto {
  @IsEnum(DocumentPartyKind)
  kind!: DocumentPartyKind;

  @IsOptional()
  @IsUUID()
  userId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  company?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_ADDRESS_LINES)
  @IsString({ each: true })
  @MaxLength(ADDRESS_LINE_MAX_LENGTH, { each: true })
  addressLines?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(DOCUMENT_VOID_REASON_MAX_LENGTH)
  reason?: string;
}

export class DocumentLinkInputDto {
  @IsEnum(DocumentLinkType)
  linkType!: DocumentLinkType;

  @IsUUID()
  targetId!: string;
}

class DocumentSettingsFields {
  @IsOptional()
  @IsString()
  @MaxLength(DOCUMENT_MESSAGE_MAX_LENGTH)
  message?: string | null;

  /** Expiry of the signing process; default at send: now + `DOCUMENT_DEFAULT_EXPIRY_DAYS`. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsISO8601()
  expiresAt?: string | null;

  /** Days after the invitation of the first reminder; null = no reminders. Default from settings. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(1)
  @Max(DOCUMENT_REMINDER_DAYS_MAX)
  reminderFirstDays?: number | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(1)
  @Max(DOCUMENT_REMINDER_DAYS_MAX)
  reminderIntervalDays?: number | null;

  @IsOptional()
  @IsBoolean()
  allowPaper?: boolean;

  @IsOptional()
  @IsBoolean()
  sharedWithCustomer?: boolean;
}

/**
 * New draft. Content: `templateVersionId` (published template version, instantiated in the document language),
 * `sourceStoredFileId` (an uploaded PDF from `POST /admin/billing/document-sources`, becomes one PDF block),
 * `definition`, or nothing (blank). The language defaults to the first customer / employee party's language, else
 * the tenant default.
 */
export class CreateAdminDocumentDto extends DocumentSettingsFields {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(DOCUMENT_TITLE_MAX_LENGTH)
  title?: string;

  @IsOptional()
  @IsIn(OUTPUT_LANGUAGES as unknown as string[])
  language?: OutputLanguage;

  @IsOptional()
  @IsUUID()
  templateVersionId?: string;

  @IsOptional()
  @IsUUID()
  sourceStoredFileId?: string;

  @IsOptional()
  @IsObject()
  definition?: DocumentDefinition;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(DOCUMENT_MAX_PARTIES)
  @ValidateNested({ each: true })
  @Type(() => DocumentPartyInputDto)
  parties?: DocumentPartyInputDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(DOCUMENT_MAX_LINKS)
  @ValidateNested({ each: true })
  @Type(() => DocumentLinkInputDto)
  links?: DocumentLinkInputDto[];
}

/** Changes of a draft (omitted fields stay; `parties` replaces the whole list). */
export class UpdateAdminDocumentDto extends DocumentSettingsFields {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(DOCUMENT_TITLE_MAX_LENGTH)
  title?: string;

  @IsOptional()
  @IsIn(OUTPUT_LANGUAGES as unknown as string[])
  language?: OutputLanguage;

  @IsOptional()
  @IsObject()
  definition?: DocumentDefinition;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(DOCUMENT_MAX_PARTIES)
  @ValidateNested({ each: true })
  @Type(() => DocumentPartyInputDto)
  parties?: DocumentPartyInputDto[];
}

/** Live preview of a draft; unsaved editor state may be passed (validated like a save, not stored). */
export class PreviewAdminDocumentDto {
  @IsOptional()
  @IsString()
  @MaxLength(DOCUMENT_TITLE_MAX_LENGTH)
  title?: string;

  @IsOptional()
  @IsIn(OUTPUT_LANGUAGES as unknown as string[])
  language?: OutputLanguage;

  @IsOptional()
  @IsObject()
  definition?: DocumentDefinition;
}

export class VoidAdminDocumentDto {
  @IsString()
  @MinLength(1)
  @MaxLength(DOCUMENT_VOID_REASON_MAX_LENGTH)
  reason!: string;
}

// ---- Responses ----

export interface DocumentPartyResponseDto {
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

export interface DocumentFieldResponseDto {
  id: string;
  fieldKey: string;
  type: DocumentFieldType;
  roleKey: string;
  required: boolean;
  blockId: string;
  areas: DocumentFieldArea[];
  filled: boolean;
}

export interface DocumentLinkResponseDto {
  id: string;
  linkType: DocumentLinkType;
  targetId: string;
  /** Number / name of the target (null when it no longer exists). */
  label: string | null;
  createdAt: string;
}

export interface DocumentEventResponseDto {
  id: string;
  type: DocumentEventType;
  partyId: string | null;
  actorUserId: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

export interface DocumentSignatureSummaryDto {
  id: string;
  partyId: string;
  signerName: string;
  method: DocumentSignatureMethod;
  authMethod: DocumentSignerAuthMethod;
  keyFingerprint: string;
  signedAt: string;
}

export interface AdminDocumentListItemDto {
  id: string;
  number: string;
  title: string;
  language: OutputLanguage;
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

export interface AdminDocumentDetailResponseDto extends AdminDocumentListItemDto {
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
  deliveredVia: DocumentDeliveryChannel | null;
  createdByUserId: string | null;
  parties: DocumentPartyResponseDto[];
  fields: DocumentFieldResponseDto[];
  links: DocumentLinkResponseDto[];
  events: DocumentEventResponseDto[];
  signatures: DocumentSignatureSummaryDto[];
  /** Draft checks (empty when sendable): definition, parties, building blocks, variables, sources. */
  sendProblems: string[];
  /** Building blocks whose latest published version differs from the one used (drafts follow the latest). */
  buildingBlocks: Array<{ blockId: string; buildingBlockId: string; version: number | null }>;
}

export interface PaginatedAdminDocumentsResponseDto {
  items: AdminDocumentListItemDto[];
  total: number;
  limit: number;
  offset: number;
}

/** The viewing customer's own party. */
export interface CustomerDocumentOwnPartyDto {
  id: string;
  roleKey: string | null;
  action: DocumentPartyAction;
  status: DocumentPartyStatus;
  /** Invited (or viewed) and the document is in progress: the signing page is available. */
  canSign: boolean;
}

export interface CustomerDocumentListItemDto {
  id: string;
  number: string;
  title: string;
  language: OutputLanguage;
  status: DocumentStatus;
  sentAt: string | null;
  expiresAt: string | null;
  completedAt: string | null;
  hasFinal: boolean;
  myParty: CustomerDocumentOwnPartyDto | null;
}

export interface CustomerDocumentPartyDto {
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

export interface CustomerDocumentDetailResponseDto extends CustomerDocumentListItemDto {
  message: string | null;
  allowPaper: boolean;
  contentPageCount: number | null;
  hasContent: boolean;
  parties: CustomerDocumentPartyDto[];
}

export interface PaginatedCustomerDocumentsResponseDto {
  items: CustomerDocumentListItemDto[];
  total: number;
  limit: number;
  offset: number;
}
