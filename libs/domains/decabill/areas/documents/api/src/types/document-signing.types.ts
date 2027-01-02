import type {
  DocumentFieldType,
  DocumentPartyKind,
  DocumentPartyStatus,
  DocumentSignatureMethod,
  DocumentSignerAuthMethod,
  DocumentStatus,
} from '../constants/documents.constants';

import type { DocumentFieldArea } from './document-definition.types';

/** How the signer confirms the use of their key: account step-up (password + second factor) or an emailed code. */
export type DocumentSigningConfirmationMode = 'step_up' | 'email_code';

/** Who signs: a customer or employee account (by document id) or an external signer (by link token). */
export type DocumentSigningTarget =
  | { kind: 'customer'; documentId: string }
  | { kind: 'employee'; documentId: string }
  | { kind: 'public'; token: string };

export interface DocumentSigningField {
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

export interface DocumentSigningPartySummary {
  id: string;
  roleKey: string | null;
  name: string;
  kind: DocumentPartyKind;
  status: DocumentPartyStatus;
  signingOrder: number;
  signedAt: string | null;
}

export interface DocumentSigningSession {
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
  fields: DocumentSigningField[];
  parties: DocumentSigningPartySummary[];
}

export interface DocumentSigningCodeResponse {
  message: string;
  /** Present when a code was (re)sent to an account (public answers stay uniform). */
  expiresAt?: string;
}

/**
 * Confirmation of the signer. Accounts (`step_up`): `currentPassword` + the second factor when enrolled (`code` +
 * `method`, or `webauthn`); `email_code` accounts and external signers: `code` from the email.
 */
export interface ConfirmDocumentSigningDto {
  currentPassword?: string;
  code?: string;
  method?: 'email' | 'totp' | 'webauthn' | 'backup_code';
  /** Answer of the security key as the browser returns it. */
  webauthn?: object;
}

export interface DocumentSigningConfirmation {
  confirmationToken: string;
  expiresAt: string;
  method: DocumentSignerAuthMethod;
}

export interface SignDocumentDto {
  confirmationToken: string;
  /** Values of the own fields by key (text, name, location: string; checkbox: boolean). */
  fields?: Record<string, string | boolean>;
  /** PNG data URL; required when the party has signature fields. */
  signatureImage?: string;
  initialsImage?: string;
  location?: string;
  /** IANA time zone of the signer. */
  timeZone: string;
  consent: true;
}

export interface DeclineDocumentDto {
  reason: string;
  /** External signers confirm with their code first. */
  confirmationToken?: string;
}

export interface DocumentSigningResult {
  documentId: string;
  partyId: string;
  partyStatus: DocumentPartyStatus;
  documentStatus: DocumentStatus;
  signatureId?: string;
}
