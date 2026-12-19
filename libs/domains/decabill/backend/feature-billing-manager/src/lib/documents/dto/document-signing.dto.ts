import { LOGIN_2FA_METHODS, WebAuthnAssertionDto } from '@forepath/identity/backend';
import { Transform, Type } from 'class-transformer';
import {
  Equals,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';

import type {
  DocumentFieldType,
  DocumentPartyKind,
  DocumentPartyStatus,
  DocumentSignatureMethod,
  DocumentSignerAuthMethod,
  DocumentStatus,
} from '../constants/document.constants';
import type { DocumentFieldArea } from '../entities/document-field.entity';
import { DOCUMENT_SIGNING_TOKEN_PATTERN } from '../services/document-signing.utils';

/** How a signer confirms the use of their key: account step-up (password + second factor) or an emailed code. */
export type DocumentSigningConfirmationMode = 'step_up' | 'email_code';

/**
 * Account confirmation (`POST .../signing/confirm`):
 * - mode `step_up`: `currentPassword` plus the second factor when the account has one (`code` + optional `method`, or
 *   `webauthn`); answers 401 `STEP_UP_2FA_REQUIRED` like the identity step-up when the factor is missing;
 * - mode `email_code`: `code` = the code emailed by `POST .../signing/request-code`.
 */
export class ConfirmDocumentSigningDto {
  @IsOptional()
  @IsString()
  @MaxLength(512)
  currentPassword?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  code?: string;

  @IsOptional()
  @IsIn(LOGIN_2FA_METHODS)
  method?: (typeof LOGIN_2FA_METHODS)[number];

  @IsOptional()
  @ValidateNested()
  @Type(() => WebAuthnAssertionDto)
  webauthn?: WebAuthnAssertionDto;
}

/** External signer: the code from the email (`POST /public/documents/sign/:token/verify-code`). */
export class VerifyDocumentSigningCodeDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(16)
  code!: string;
}

/** Electronic signature of a party (`POST .../sign`). */
export class SignDocumentDto {
  @IsString()
  @Matches(DOCUMENT_SIGNING_TOKEN_PATTERN, { message: 'confirmationToken is invalid' })
  confirmationToken!: string;

  /** Values of the party's own fields by field key (text, name, location: string; checkbox: boolean). */
  @IsOptional()
  @IsObject()
  fields?: Record<string, string | boolean>;

  /** PNG as data URL (`data:image/png;base64,...`) or base64; required when the party has signature fields. */
  @IsOptional()
  @IsString()
  @MaxLength(700_000)
  signatureImage?: string;

  /** PNG (same format); required when the party has initials fields. */
  @IsOptional()
  @IsString()
  @MaxLength(700_000)
  initialsImage?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  location?: string;

  /** IANA time zone of the signer (`Europe/Berlin`). */
  @IsString()
  @MaxLength(64)
  timeZone!: string;

  @Equals(true, { message: 'consent must be given' })
  consent!: true;
}

/** Declining (terminal for the document). External signers confirm with their code first. */
export class DeclineDocumentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason!: string;

  @IsOptional()
  @IsString()
  @Matches(DOCUMENT_SIGNING_TOKEN_PATTERN, { message: 'confirmationToken is invalid' })
  confirmationToken?: string;
}

function parseJsonObject({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') {
    return value;
  }

  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function parseBoolean({ value }: { value: unknown }): unknown {
  if (value === 'true') return true;

  if (value === 'false') return false;

  return value;
}

/**
 * Paper signature (multipart): files `scan` (PDF / JPEG / PNG, at most 15 MiB), `signature` (cropped PNG) and
 * optionally `initials` (PNG); text parts below (`fields` as JSON).
 */
export class PaperSignatureDto {
  /** Required when the signer uploads (not for employee uploads). */
  @IsOptional()
  @IsString()
  @Matches(DOCUMENT_SIGNING_TOKEN_PATTERN, { message: 'confirmationToken is invalid' })
  confirmationToken?: string;

  @IsOptional()
  @Transform(parseJsonObject)
  @IsObject()
  fields?: Record<string, string | boolean>;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  location?: string;

  @IsString()
  @MaxLength(64)
  timeZone!: string;

  /** Signer uploads must confirm; ignored for employee uploads. */
  @IsOptional()
  @Transform(parseBoolean)
  @IsBoolean()
  consent?: boolean;
}

/** Uploaded multipart file (multer memory storage). */
export interface UploadedSigningFile {
  originalname?: string;
  mimetype?: string;
  size?: number;
  buffer?: Buffer;
}

export interface PaperSignatureFiles {
  scan?: UploadedSigningFile[];
  signature?: UploadedSigningFile[];
  initials?: UploadedSigningFile[];
}

export interface DocumentSigningFieldDto {
  key: string;
  type: DocumentFieldType;
  roleKey: string;
  required: boolean;
  areas: DocumentFieldArea[];
  /** Filled value (own fields once signed, earlier signers' values read-only); null when empty. */
  value: string | null;
  /** The field belongs to the signing party. */
  own: boolean;
}

export interface DocumentSigningPartySummaryDto {
  id: string;
  roleKey: string | null;
  name: string;
  kind: DocumentPartyKind;
  status: DocumentPartyStatus;
  signingOrder: number;
  signedAt: string | null;
}

/** Signing session of a party (account or link). */
export interface DocumentSigningSessionDto {
  documentId: string;
  number: string;
  title: string;
  language: string;
  status: DocumentStatus;
  expiresAt: string | null;
  allowPaper: boolean;
  /** Message of the sender. */
  message: string | null;
  contentPageCount: number | null;
  contentSha256: string | null;
  party: {
    id: string;
    roleKey: string | null;
    name: string;
    email: string;
    kind: DocumentPartyKind;
    status: DocumentPartyStatus;
    signedAt: string | null;
    method: DocumentSignatureMethod | null;
  };
  /** The party can sign / decline now (document in progress, party invited and its tier active). */
  canSign: boolean;
  confirmation: DocumentSigningConfirmationMode;
  consent: { text: string; version: string };
  /** City of the signer's profile (prefill of the location). */
  locationSuggestion: string | null;
  fields: DocumentSigningFieldDto[];
  parties: DocumentSigningPartySummaryDto[];
}

export interface DocumentSigningCodeResponseDto {
  message: string;
  /** Present when a code was (re)sent to the account (accounts only; public answers stay uniform). */
  expiresAt?: string;
}

export interface DocumentSigningConfirmationResponseDto {
  confirmationToken: string;
  expiresAt: string;
  method: DocumentSignerAuthMethod;
}

export interface DocumentSigningResultDto {
  documentId: string;
  partyId: string;
  partyStatus: DocumentPartyStatus;
  documentStatus: DocumentStatus;
  signatureId?: string;
}
