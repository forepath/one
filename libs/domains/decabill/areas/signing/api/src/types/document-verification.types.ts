/** `modified`: signed, but changed afterwards. `unknown`: not from this tenant, or without a signature. */
export type DocumentVerificationVerdict = 'authentic' | 'modified' | 'invalid' | 'unknown';

/** One signature in a checked document. Only what the file itself shows. */
export interface DocumentVerificationSignature {
  valid: boolean;
  /** `platform_seal` or `signer` for keys of the tenant, otherwise missing. */
  kind?: string;
  signerName?: string;
  signingTime?: string;
  reason?: string;
  location?: string;
}

export interface DocumentVerificationResult {
  verdict: DocumentVerificationVerdict;
  /** The document id as printed (7 characters), if the file is registered. */
  documentId?: string;
  registeredAt?: string;
  /** SHA-256 of the checked file. */
  contentSha256?: string;
  signatures: DocumentVerificationSignature[];
}

/** Whether a document id exists. No file and no names. */
export interface DocumentIdLookupResult {
  found: boolean;
  documentId?: string;
  registeredAt?: string;
  signed?: boolean;
}
