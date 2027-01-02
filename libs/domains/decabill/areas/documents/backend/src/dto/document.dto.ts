import {
  DOCUMENT_MAX_LINKS,
  DOCUMENT_MAX_PARTIES,
  DOCUMENT_MESSAGE_MAX_LENGTH,
  DOCUMENT_REMINDER_DAYS_MAX,
  DOCUMENT_ROLE_KEY_PATTERN,
  DOCUMENT_TITLE_MAX_LENGTH,
  DOCUMENT_VOID_REASON_MAX_LENGTH,
  type DocumentDefinition,
  DocumentLinkType,
  DocumentPartyAction,
  DocumentPartyKind,
} from '@decabill/documents-api';
import { OUTPUT_LANGUAGES, type OutputLanguage } from '@forepath/shared/backend/util-i18n';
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
