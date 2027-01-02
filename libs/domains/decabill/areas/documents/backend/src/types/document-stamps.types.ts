import { type DocumentFieldArea, DocumentFieldType, DocumentSignatureMethod } from '@decabill/documents-api';

/** The signature of one signer as printed on the document. */
export interface StampSignature {
  roleKey: string;
  signerName: string;
  signedAt: Date;
  timeZone: string;
  location?: string | null;
  method: DocumentSignatureMethod;
  /** Short evidence id (first characters of the signature id). */
  signatureIdShort: string;
  /** Short key fingerprint (`sha256:` + 16 hex). */
  keyFingerprintShort: string;
  signatureImage?: Buffer | null;
  initialsImage?: Buffer | null;
}

/** A field of the sent document with its filled value. */
export interface StampField {
  fieldKey: string;
  type: DocumentFieldType;
  roleKey: string;
  areas: DocumentFieldArea[];
  value?: string | null;
}
