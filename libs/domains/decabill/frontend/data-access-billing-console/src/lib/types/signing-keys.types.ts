/** Kind of a document signing key of the tenant (`GET /admin/billing/signing-keys`). */
export type SigningKeyKind = 'tenant_ca' | 'platform_seal' | 'signer';

export const SIGNING_KEY_KINDS: readonly SigningKeyKind[] = ['tenant_ca', 'platform_seal', 'signer'];

/** Owner of a signing key. */
export type SigningKeyOwnerType = 'tenant' | 'user' | 'external_signer';

/** Public data of a signing key (private keys are never returned). */
export interface SigningKeyResponse {
  id: string;
  kind: SigningKeyKind;
  ownerType: SigningKeyOwnerType;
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

export interface PaginatedSigningKeysResponse {
  items: SigningKeyResponse[];
  total: number;
  limit: number;
  offset: number;
}

export interface ListSigningKeysParams {
  kind?: SigningKeyKind | null;
  ownerType?: SigningKeyOwnerType | null;
  /** Case-insensitive match on subject name, fingerprint or certificate serial. */
  search?: string | null;
  limit?: number;
  offset?: number;
}
