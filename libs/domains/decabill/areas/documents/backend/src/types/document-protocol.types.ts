import {
  type DocumentEventType,
  DocumentPartyKind,
  type DocumentSignatureMethod,
  type DocumentSignerAuthMethod,
} from '@decabill/documents-api';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';

/** One signature as listed on the protocol pages. */
export interface ProtocolSignature {
  partyId: string;
  roleLabel: string;
  kind: DocumentPartyKind;
  /** Customer or employee number of account parties. */
  accountNumber?: string | null;
  name: string;
  email: string;
  signedAt: Date;
  timeZone: string;
  location?: string | null;
  method: DocumentSignatureMethod;
  authMethod: DocumentSignerAuthMethod;
  ipAddress?: string | null;
  userAgent?: string | null;
  signatureId: string;
  keyFingerprint: string;
  certificateSerial: string;
  consentVersion: string;
  uploadedByName?: string | null;
  signatureImage?: Buffer | null;
}

/** One entry of the event log. */
export interface ProtocolEvent {
  type: DocumentEventType;
  at: Date;
  partyName?: string | null;
  ipAddress?: string | null;
}

/** Everything the protocol pages show. */
export interface ProtocolInput {
  language: OutputLanguage;
  title: string;
  number: string;
  /** Printed Document ID of the final file (reserved before rendering). */
  documentIdShort: string;
  verifyUrl: string;
  contentSha256: string;
  contentPages: number;
  templateLabel?: string | null;
  buildingBlocks?: string[];
  sentAt?: Date | null;
  completedAt: Date;
  signatures: ProtocolSignature[];
  copies: Array<{ name: string; email: string }>;
  events: ProtocolEvent[];
}
