/**
 * Signing of documents (mirrors the billing manager's `document-signing` and `document-verification` DTOs).
 *
 * One signing flow serves three kinds of signers, selected by {@link DocumentSigningTarget}:
 * - customers (`/documents/:id/signing`), employees (`/admin/billing/documents/:id/signing`): signed-in accounts;
 * - external signers (`/public/documents/sign/:token`): the link token from the invitation email.
 */
import type { Login2faMethod, WebAuthnAssertion } from '@forepath/identity/frontend';

/** Field types of signable documents (same list as the billing manager). */
export type DocumentSigningFieldType = 'signature' | 'initials' | 'date' | 'location' | 'name' | 'text' | 'checkbox';

export type DocumentSigningDocumentStatus =
  | 'draft'
  | 'in_progress'
  | 'completing'
  | 'completed'
  | 'declined'
  | 'voided'
  | 'expired';

export type DocumentSigningPartyKind = 'employee' | 'customer' | 'external';

export type DocumentSigningPartyStatus = 'pending' | 'invited' | 'viewed' | 'signed' | 'declined' | 'replaced';

export type DocumentSigningMethod = 'electronic' | 'paper';

export type DocumentSignerAuthMethod = 'step_up' | 'email_code' | 'employee_upload';

/** How the signer confirms the use of their key: account step-up (password + second factor) or an emailed code. */
export type DocumentSigningConfirmationMode = 'step_up' | 'email_code';

/** Who signs: a customer or employee account (by document id) or an external signer (by link token). */
export type DocumentSigningTarget =
  | { kind: 'customer'; documentId: string }
  | { kind: 'employee'; documentId: string }
  | { kind: 'public'; token: string };

/** Area of a field on a content PDF page (normalized 0..1, origin top left, `page` 1-based). */
export interface DocumentSigningFieldArea {
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DocumentSigningField {
  key: string;
  type: DocumentSigningFieldType;
  roleKey: string;
  required: boolean;
  areas: DocumentSigningFieldArea[];
  /** Filled value (own fields once signed, earlier signers' values read-only); null when empty. */
  value: string | null;
  /** The field belongs to the signing party. */
  own: boolean;
}

export interface DocumentSigningPartySummary {
  id: string;
  roleKey: string | null;
  name: string;
  kind: DocumentSigningPartyKind;
  status: DocumentSigningPartyStatus;
  signingOrder: number;
  signedAt: string | null;
}

export interface DocumentSigningSession {
  documentId: string;
  number: string;
  title: string;
  language: string;
  status: DocumentSigningDocumentStatus;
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
    kind: DocumentSigningPartyKind;
    status: DocumentSigningPartyStatus;
    signedAt: string | null;
    method: DocumentSigningMethod | null;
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
  method?: Login2faMethod;
  webauthn?: WebAuthnAssertion;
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

/** Paper signature: the scan plus the signature (and initials) cropped from it in the browser. */
export interface PaperSignaturePayload {
  scan: File;
  /** Cropped signature PNG (data URL). */
  signatureImage: string;
  initialsImage?: string | null;
  /** Required when the signer uploads (not for employee uploads on behalf of a party). */
  confirmationToken?: string | null;
  fields?: Record<string, string | boolean>;
  location?: string | null;
  timeZone: string;
  consent?: boolean;
}

export interface DocumentSigningResult {
  documentId: string;
  partyId: string;
  partyStatus: DocumentSigningPartyStatus;
  documentStatus: DocumentSigningDocumentStatus;
  signatureId?: string;
}

// ---- Public verification (`/public/documents/verify`) ----

export type DocumentVerificationVerdict = 'authentic' | 'modified' | 'invalid' | 'unknown';

export interface DocumentVerificationSignature {
  valid: boolean;
  /** `platform_seal` or `signer` (tenant keys); absent for foreign signatures. */
  kind?: string;
  signerName?: string;
  signingTime?: string;
  reason?: string;
  location?: string;
}

export interface DocumentVerificationResult {
  verdict: DocumentVerificationVerdict;
  /** Printed Document ID (7 chars) of the registered file. */
  documentId?: string;
  registeredAt?: string;
  contentSha256?: string;
  signatures: DocumentVerificationSignature[];
}

export interface DocumentIdLookupResult {
  found: boolean;
  documentId?: string;
  registeredAt?: string;
  /** The registry entry carries a valid signature for its stored digests. */
  signed?: boolean;
}
