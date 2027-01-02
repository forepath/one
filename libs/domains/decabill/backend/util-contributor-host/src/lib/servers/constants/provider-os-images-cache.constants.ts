/** Default TTL for provider OS image catalogs (24 hours). */
export const DEFAULT_PROVIDER_OS_IMAGES_CACHE_TTL_SECONDS = 24 * 60 * 60;

/**
 * Version of the cached catalog format. Bump it when the mapping to canonical ids changes, so catalogs cached with the
 * old ids are not served until they expire (v2: DigitalOcean ids from slugs, `rockylinux` / `almalinux` aliases).
 */
export const PROVIDER_OS_IMAGES_CACHE_VERSION = 'v2';

/** Static fallback catalogs (provider API errors) are cached briefly so an outage does not stick for a day. */
export const PROVIDER_OS_IMAGES_FALLBACK_CACHE_TTL_SECONDS = 5 * 60;
