/** Validity of a tenant root certificate (20 years). */
export const TENANT_CA_VALIDITY_DAYS = 7305;

/** Renew a key this long before its certificate expires (signatures must never use an expiring certificate). */
export const SIGNING_KEY_RENEWAL_MARGIN_DAYS = 7;

/** ECDSA P-256 with SHA-256: supported by PDF readers for PAdES (Ed25519 is not). */
export const SIGNING_KEY_ALGORITHM: EcKeyGenParams & EcdsaParams = {
  name: 'ECDSA',
  namedCurve: 'P-256',
  hash: 'SHA-256',
};

export const SIGNING_KEY_ALGORITHM_ID = 'ecdsa-p256';

/** Bytes reserved for the CMS signature in `/Contents` (hex doubles it); enough for an ECDSA chain of 3 certificates. */
export const DEFAULT_SIGNATURE_CONTENTS_BYTES = 12_288;

/** Name in certificates of a tenant without a company name. */
export const FALLBACK_CERTIFICATE_NAME = 'Decabill';

/** Permission of access tokens for everything about documents to sign. */
export const DOCUMENTS_ADMIN_SCOPE = 'documents:admin';

/** Unauthenticated verification: strict per-client limit (uploads are hashed and parsed). */
export const PUBLIC_DOCUMENT_VERIFICATION_THROTTLE = { default: { limit: 10, ttl: 60_000 } };
