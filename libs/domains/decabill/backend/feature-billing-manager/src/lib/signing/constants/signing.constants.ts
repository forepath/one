/** Kinds of keys of the document signing PKI of a tenant. */
export enum SigningKeyKind {
  /** Root certificate of the tenant's signing CA (issues all other certificates). */
  TENANT_CA = 'tenant_ca',
  /** Platform seal of the tenant: seals every generated document. */
  PLATFORM_SEAL = 'platform_seal',
  /** Personal key of a signing party (account or external signer). */
  SIGNER = 'signer',
}

/** Owners of signer keys. */
export enum SigningKeyOwnerType {
  TENANT = 'tenant',
  USER = 'user',
  EXTERNAL_SIGNER = 'external_signer',
}

/** Validity of a tenant root certificate (20 years). */
export const TENANT_CA_VALIDITY_DAYS = 7305;

/** Default rotation interval of the platform seal key (`DOCUMENT_PLATFORM_KEY_ROTATION_DAYS`). */
export const DEFAULT_PLATFORM_KEY_ROTATION_DAYS = 365;

/** Default validity of signer keys (`DOCUMENT_SIGNER_KEY_VALIDITY_DAYS`); renewed on the next signature after expiry. */
export const DEFAULT_SIGNER_KEY_VALIDITY_DAYS = 730;

export const PLATFORM_KEY_ROTATION_DAYS_SETTING = 'DOCUMENT_PLATFORM_KEY_ROTATION_DAYS';
export const SIGNER_KEY_VALIDITY_DAYS_SETTING = 'DOCUMENT_SIGNER_KEY_VALIDITY_DAYS';

/** Renew a key this long before its certificate expires (signatures must never use an expiring certificate). */
export const SIGNING_KEY_RENEWAL_MARGIN_DAYS = 7;
