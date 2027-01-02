import type { SignerKeyRecord, SignerSubject, SignerType, SealOptions, SignPdfInput } from './types/signing.types';

/**
 * The certificates and keys of a tenant. Private keys never leave the area. On the server `Content` is `Buffer`, so a
 * sealed document can be stored without a conversion.
 */
export interface SigningApi<Content extends Uint8Array = Uint8Array> {
  /** Seals a PDF for the tenant. Other content and a PDF that cannot be sealed come back unchanged. */
  seal(content: Content, options?: Pick<SealOptions, 'tenantId' | 'documentId'>): Promise<Content>;
  /** For documents that need a seal: fails instead of giving back a PDF without one. */
  sealOrThrow(content: Content, options?: SealOptions): Promise<Content>;
  /** The key of a person who signs. Creates or renews it when needed. */
  getSignerKey(tenantId: string, type: SignerType, ownerId: string, subject: SignerSubject): Promise<SignerKeyRecord>;
  /** ECDSA signature as base64. Also works with a key that was replaced in the meantime. */
  signDetached(tenantId: string, keyId: string, data: Uint8Array): Promise<string>;
  /** Adds the signature of a person to a PDF. Earlier signatures stay valid. */
  signPdf(pdf: Content, input: SignPdfInput): Promise<Content>;
  /** Name of the tenant in its certificates: the company name, otherwise a neutral one. */
  getTenantCertificateName(): string;
}
