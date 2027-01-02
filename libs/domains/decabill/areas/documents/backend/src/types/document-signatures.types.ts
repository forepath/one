import { DocumentPartyKind, type DocumentSignatureMethod, DocumentSignerAuthMethod } from '@decabill/documents-api';

import type { DocumentFieldEntity } from '../entities/document-field.entity';
import type { DocumentPartyEntity } from '../entities/document-party.entity';
import type { DocumentEntity } from '../entities/document.entity';

/** Where a request of a signer comes from. */
export interface SigningRequestMeta {
  ipAddress?: string | null;
  userAgent?: string | null;
}

/** A party invited by a tier change (external parties carry their fresh signing link). */
export interface PartyInvitation {
  party: DocumentPartyEntity;
  signingLink?: string;
}

/** Result of a round: who was invited, or that nobody is left to sign. */
export interface SigningRound {
  document: DocumentEntity;
  invitations: PartyInvitation[];
  allSigned: boolean;
}

/** Input of one signature (electronic or paper; by the signer or uploaded by an employee). */
export interface RecordSignatureInput {
  document: DocumentEntity;
  party: DocumentPartyEntity;
  method: DocumentSignatureMethod;
  /** Required for signer actions (the token from step-up / code verification). */
  confirmationToken?: string | null;
  /** Employee who uploads a paper signature on the signer's behalf (no signer confirmation). */
  employeeUploadUserId?: string | null;
  /** Account of the acting signer (audit). */
  actorUserId?: string | null;
  fields?: Record<string, string | boolean> | null;
  signatureImage?: Buffer | null;
  initialsImage?: Buffer | null;
  paperScan?: { buffer: Buffer; type: PaperScanType } | null;
  location?: string | null;
  timeZone: string;
  consent: boolean;
  meta: SigningRequestMeta;
}

/** What the values of the fields of one party depend on. */
export interface FieldValuesInput {
  fields: DocumentFieldEntity[];
  given: Record<string, string | boolean>;
  hasSignature: boolean;
  hasInitials: boolean;
  partyName: string;
  location: string | null;
  language: 'en' | 'de';
  timeZone: string;
  signedAt: Date;
}

/** Values as they are stored, and as they go into the hash of the evidence. */
export interface FieldValues {
  stored: Record<string, string | null>;
  hashed: Record<string, string>;
}

/** Checked files of a paper signature. */
export interface PaperSignatureUpload {
  scan: { buffer: Buffer; type: PaperScanType };
  signature: Buffer;
  initials: Buffer | null;
}

/** Account signer: customers sign their customer parties, employees (admins / managers) their employee parties. */
export interface AccountSigner {
  userId: string;
  /** Refresh session id of the access token (SAML step-up). */
  sid?: string;
  kind: Exclude<DocumentPartyKind, typeof DocumentPartyKind.EXTERNAL>;
}

export interface IssuedSigningConfirmation {
  confirmationToken: string;
  expiresAt: Date;
  method: DocumentSignerAuthMethod;
}

export type PaperScanType = 'application/pdf' | 'image/jpeg' | 'image/png';
