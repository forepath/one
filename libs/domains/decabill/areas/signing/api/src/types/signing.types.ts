import type { SigningKeyOwnerType } from '../constants/signing.constants';

/** People have a key of their own, with or without an account. */
export type SignerType = Exclude<SigningKeyOwnerType, 'tenant'>;

/** Who a certificate is for. */
export interface SignerSubject {
  commonName: string;
  organization?: string;
  email?: string;
}

/** Public data of the key that a person signs with. */
export interface SignerKeyRecord {
  readonly id: string;
  readonly certificateSerial: string;
  /** `sha256:<hex>` of the certificate. */
  readonly fingerprint: string;
}

export interface SealOptions {
  /** Without it, the tenant of the request. */
  tenantId?: string;
  /** Shown in the reason of the seal, unless there is a `reason`. */
  documentId?: string;
  reason?: string;
  signingTime?: Date;
}

/** What a PDF reader shows about a signature. */
export interface PdfSignatureInfo {
  /** Unique within the document, for example `Signer-2`. */
  fieldName: string;
  name?: string;
  reason?: string;
  location?: string;
  contactInfo?: string;
  signingTime: Date;
}

export interface SignPdfInput {
  tenantId: string;
  keyId: string;
  /** If the key is missing, the current key of this person signs. Without `ownerId` that fails. */
  fallback: { type: SignerType; ownerId: string | null; subject: SignerSubject };
  signature: PdfSignatureInfo;
}
