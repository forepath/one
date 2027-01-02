import type { SigningKeyKind } from '@decabill/signing-api';

/** Produces the CMS (DER) for the bytes covered by the signature's ByteRange. */
export type PdfCmsSigner = (signedBytes: Buffer) => Promise<Buffer>;

/** A signature found in a PDF. */
export interface ExtractedPdfSignature {
  byteRange: [number, number, number, number];
  /** DER of the CMS (trailing zero padding removed). */
  cms: Buffer;
  /** Bytes covered by the ByteRange. */
  signedBytes: Buffer;
  /** The signature covers the file up to its end (no later revision). */
  coversWholeFile: boolean;
  name?: string;
  reason?: string;
  location?: string;
  signingTime?: Date;
  subFilter?: string;
}

export interface CmsVerificationResult {
  /** Signature matches the data and the signer certificate chains to one of the trusted roots. */
  valid: boolean;
  /** Signature matches the data (independent of trust). */
  intact: boolean;
  /** Signer certificate chains to a trusted root. */
  trusted: boolean;
  signerSubject?: string;
  signerSerialNumber?: string;
  /** DER of the signer certificate (for fingerprints / registry lookups). */
  signerCertificateDer?: Buffer;
  error?: string;
}

/** Verification of one embedded signature. */
export interface VerifiedPdfSignature {
  /** Intact and chains to the tenant root. */
  valid: boolean;
  /** Covers the whole file (true for the last signature of an unmodified file). */
  coversWholeFile: boolean;
  signerName?: string;
  reason?: string;
  location?: string;
  signingTime?: Date;
  /** `sha256:<hex>` of the signer certificate. */
  certificateFingerprint?: string;
  /** Kind of the tenant key that signed (platform seal, signer), when it is one of the tenant's keys. */
  keyKind?: SigningKeyKind;
  error?: string;
}

/** Result of verifying a PDF's embedded signatures. */
export interface PdfVerificationResult {
  /** `valid`: all signatures valid and the last one covers the whole file; `modified`: changed after signing. */
  verdict: 'valid' | 'invalid' | 'modified' | 'unsigned';
  signatures: VerifiedPdfSignature[];
}
