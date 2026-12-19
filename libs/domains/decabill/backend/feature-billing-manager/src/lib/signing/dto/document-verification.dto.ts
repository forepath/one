/** Outcome of a public document verification. */
export type DocumentVerificationVerdict = 'authentic' | 'modified' | 'invalid' | 'unknown';

/** One embedded signature of a verified document (no personal data beyond what the file itself shows). */
export interface DocumentVerificationSignatureDto {
  valid: boolean;
  /** `platform_seal` or `signer` (tenant keys); absent for foreign signatures. */
  kind?: string;
  signerName?: string;
  signingTime?: string;
  reason?: string;
  location?: string;
}

export interface DocumentVerificationResponseDto {
  verdict: DocumentVerificationVerdict;
  /** Printed Document ID (7 chars) of the registered file, when the file is registered. */
  documentId?: string;
  /** Registration time of the file. */
  registeredAt?: string;
  /** SHA-256 of the uploaded file. */
  contentSha256?: string;
  signatures: DocumentVerificationSignatureDto[];
}

/** Lookup by printed Document ID: existence only (no file, no names). */
export interface DocumentIdLookupResponseDto {
  found: boolean;
  documentId?: string;
  registeredAt?: string;
  /** The registry entry carries a valid signature for its stored digests. */
  signed?: boolean;
}

export interface SigningKeyResponseDto {
  id: string;
  kind: string;
  ownerType: string;
  ownerId: string | null;
  algorithm: string;
  subjectName: string;
  fingerprint: string;
  certificateSerial: string;
  notBefore: string;
  notAfter: string;
  createdAt: string;
  retiredAt: string | null;
}

export interface PaginatedSigningKeysResponseDto {
  items: SigningKeyResponseDto[];
  total: number;
  limit: number;
  offset: number;
}
