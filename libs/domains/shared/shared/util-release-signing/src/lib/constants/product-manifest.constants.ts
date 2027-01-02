/**
 * A product release manifest: one signed document per product and release that names what the release ships — the
 * container images by digest and the downloadable files by SHA-256 — and the commit it was built from. Published next
 * to the release (`<product>-release-manifest-<version>.json` + `.sig`), so operators and self-hosted installs can pin
 * images by a verified digest and check downloads against a signed checksum instead of a checksum stored next to the
 * file. Products, images and keys are supplied by the caller; nothing here knows one.
 *
 * The schema is forward compatible: unknown top-level fields are kept (the signature covers the bytes as received).
 */
export const PRODUCT_RELEASE_MANIFEST_SCHEMA_VERSION = 1;
