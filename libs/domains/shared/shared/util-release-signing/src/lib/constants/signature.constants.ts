/**
 * Release signatures: ECDSA P-256 with SHA-256 over a document's canonical JSON bytes (`canonicalJson`), DER-encoded
 * and base64'd, named by a key id. The private key exists only as a CI secret held by the product owner; verifiers
 * trust a set of public keys (PEM) compiled into the product or its release tooling (`resolveTrustedReleaseKeys`).
 * Every key set is pluggable: nothing in here knows a product or a key.
 */
export const RELEASE_SIGNATURE_ALGORITHM = 'ecdsa-p256-sha256';
