import type { OsImageDto } from '../dto/os-image.dto';

/** Default TTL for provider OS image catalogs (24 hours). */
export const DEFAULT_PROVIDER_OS_IMAGES_CACHE_TTL_SECONDS = 24 * 60 * 60;

export interface ProviderOsImagesCacheClient {
  getJson<T>(key: string): Promise<T | null>;
  setJson<T>(key: string, value: T, ttlSeconds: number): Promise<boolean | void>;
}

export function readProviderOsImagesCacheTtlSeconds(env: NodeJS.ProcessEnv = process.env): number {
  const parsed = parseInt(
    env['PROVIDER_OS_IMAGES_CACHE_TTL_SECONDS'] ?? `${DEFAULT_PROVIDER_OS_IMAGES_CACHE_TTL_SECONDS}`,
    10,
  );

  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_PROVIDER_OS_IMAGES_CACHE_TTL_SECONDS;
}

/**
 * Version of the cached catalog format. Bump it when the mapping to canonical ids changes, so catalogs cached with the
 * old ids are not served until they expire (v2: DigitalOcean ids from slugs, `rockylinux` / `almalinux` aliases).
 */
export const PROVIDER_OS_IMAGES_CACHE_VERSION = 'v2';

/**
 * Cache key per provider. OS image catalogs only list the provider's public system / distribution images, which are
 * the same for every account, so the key carries no credential scope (and no derivative of the API token).
 */
export function buildProviderOsImagesCacheKey(keyPrefix: string, providerId: string): string {
  const prefix = keyPrefix.trim() || 'agenstra';

  return `${prefix}:provider-os-images:${PROVIDER_OS_IMAGES_CACHE_VERSION}:${providerId}`;
}

/** Static fallback catalogs (provider API errors) are cached briefly so an outage does not stick for a day. */
export const PROVIDER_OS_IMAGES_FALLBACK_CACHE_TTL_SECONDS = 5 * 60;

export interface ProviderOsImagesLoadResult {
  images: OsImageDto[];
  /** True when the provider API failed and the static fallback catalog was used. */
  isFallback: boolean;
  /**
   * False when the result must not be shared through the provider-wide cache entry, e.g. a fallback caused by
   * rejected credentials (401/403) of one service type. Defaults to true.
   */
  cacheable?: boolean;
}

/** Returns the cached catalog or loads and caches it (fallback catalogs with a short TTL). */
export async function getOrSetProviderOsImagesCatalog(
  cache: ProviderOsImagesCacheClient | null | undefined,
  params: { keyPrefix: string; providerId: string; ttlSeconds?: number },
  loader: () => Promise<ProviderOsImagesLoadResult>,
): Promise<OsImageDto[]> {
  if (!cache) {
    return (await loader()).images;
  }

  const key = buildProviderOsImagesCacheKey(params.keyPrefix, params.providerId);
  const cached = await cache.getJson<OsImageDto[]>(key);

  if (Array.isArray(cached) && cached.length > 0) {
    return cached;
  }

  const fresh = await loader();

  if (fresh.cacheable === false) {
    return fresh.images;
  }

  const ttlSeconds = fresh.isFallback
    ? PROVIDER_OS_IMAGES_FALLBACK_CACHE_TTL_SECONDS
    : (params.ttlSeconds ?? readProviderOsImagesCacheTtlSeconds());

  await cache.setJson(key, fresh.images, ttlSeconds);

  return fresh.images;
}
