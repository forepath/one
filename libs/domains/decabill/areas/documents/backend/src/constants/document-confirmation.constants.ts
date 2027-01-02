/** Same rules as for the sign-in: how somebody confirms with a second factor. */
export const DOCUMENT_CONFIRMATION_METHODS = ['email', 'totp', 'webauthn', 'backup_code'] as const;

/** base64url without padding (WebAuthn JSON encoding). */
export const BASE64URL = /^[A-Za-z0-9_-]+$/;
/** Generous upper bounds: real responses are a few hundred bytes (attestation objects a few KiB). */
export const ID_MAX_LENGTH = 1024;
export const CLIENT_DATA_MAX_LENGTH = 4096;
export const AUTHENTICATOR_DATA_MAX_LENGTH = 4096;
/** ML-DSA (post-quantum) signatures are up to ~6.2k base64url characters (ML-DSA-87: 4627 bytes). */
export const SIGNATURE_MAX_LENGTH = 8192;
