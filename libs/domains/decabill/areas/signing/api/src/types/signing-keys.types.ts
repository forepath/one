import type { SigningKeyKind, SigningKeyOwnerType } from '../constants/signing.constants';

/** Public data of a signing key. Nothing ever returns a private key. */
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
  /** Part of the subject name, the fingerprint or the certificate serial. Upper and lower case are the same. */
  search?: string | null;
  limit?: number;
  offset?: number;
}
