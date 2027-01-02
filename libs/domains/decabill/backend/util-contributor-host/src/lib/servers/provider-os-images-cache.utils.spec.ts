import type { OsImageDto } from './os-image.dto';

import {
  buildProviderOsImagesCacheKey,
  getOrSetProviderOsImagesCatalog,
  readProviderOsImagesCacheTtlSeconds,
} from './provider-os-images-cache.utils';
import {
  DEFAULT_PROVIDER_OS_IMAGES_CACHE_TTL_SECONDS,
  PROVIDER_OS_IMAGES_FALLBACK_CACHE_TTL_SECONDS,
} from './constants/provider-os-images-cache.constants';

const image: OsImageDto = {
  id: 'ubuntu-26.04',
  providerImage: 'ubuntu-26.04',
  distribution: 'ubuntu',
  version: '26.04',
  label: 'Ubuntu 26.04',
  architectures: ['x86'],
};

describe('provider-os-images-cache.utils', () => {
  const params = { keyPrefix: 'decabill', providerId: 'hetzner', ttlSeconds: 3600 };

  function createCache(cached: OsImageDto[] | null = null) {
    return {
      getJson: jest.fn().mockResolvedValue(cached),
      setJson: jest.fn().mockResolvedValue(true),
    };
  }

  describe('buildProviderOsImagesCacheKey', () => {
    it('is scoped by provider only (public catalogs, no credential material)', () => {
      expect(buildProviderOsImagesCacheKey('decabill', 'hetzner')).toBe('decabill:provider-os-images:v2:hetzner');
      expect(buildProviderOsImagesCacheKey('decabill', 'digital-ocean')).not.toBe(
        buildProviderOsImagesCacheKey('decabill', 'hetzner'),
      );
    });

    it('defaults an empty prefix', () => {
      expect(buildProviderOsImagesCacheKey('  ', 'hetzner')).toBe('agenstra:provider-os-images:v2:hetzner');
    });
  });

  describe('readProviderOsImagesCacheTtlSeconds', () => {
    it('reads the env value and falls back for invalid values', () => {
      expect(readProviderOsImagesCacheTtlSeconds({ PROVIDER_OS_IMAGES_CACHE_TTL_SECONDS: '120' })).toBe(120);
      expect(readProviderOsImagesCacheTtlSeconds({})).toBe(DEFAULT_PROVIDER_OS_IMAGES_CACHE_TTL_SECONDS);
      expect(readProviderOsImagesCacheTtlSeconds({ PROVIDER_OS_IMAGES_CACHE_TTL_SECONDS: 'abc' })).toBe(
        DEFAULT_PROVIDER_OS_IMAGES_CACHE_TTL_SECONDS,
      );
      expect(readProviderOsImagesCacheTtlSeconds({ PROVIDER_OS_IMAGES_CACHE_TTL_SECONDS: '0' })).toBe(
        DEFAULT_PROVIDER_OS_IMAGES_CACHE_TTL_SECONDS,
      );
    });
  });

  describe('getOrSetProviderOsImagesCatalog', () => {
    it('returns cached catalogs without calling the loader', async () => {
      const cache = createCache([image]);
      const loader = jest.fn();

      await expect(getOrSetProviderOsImagesCatalog(cache, params, loader)).resolves.toEqual([image]);
      expect(loader).not.toHaveBeenCalled();
      expect(cache.getJson).toHaveBeenCalledWith(buildProviderOsImagesCacheKey('decabill', 'hetzner'));
      expect(cache.setJson).not.toHaveBeenCalled();
    });

    it('loads and stores with the normal TTL on a miss', async () => {
      const cache = createCache(null);
      const loader = jest.fn().mockResolvedValue({ images: [image], isFallback: false });

      await expect(getOrSetProviderOsImagesCatalog(cache, params, loader)).resolves.toEqual([image]);
      expect(cache.setJson).toHaveBeenCalledWith(buildProviderOsImagesCacheKey('decabill', 'hetzner'), [image], 3600);
    });

    it('treats an empty cached catalog as a miss and uses the env TTL without an explicit one', async () => {
      const cache = createCache([]);
      const loader = jest.fn().mockResolvedValue({ images: [image], isFallback: false });
      const previous = process.env['PROVIDER_OS_IMAGES_CACHE_TTL_SECONDS'];

      process.env['PROVIDER_OS_IMAGES_CACHE_TTL_SECONDS'] = '777';

      try {
        await getOrSetProviderOsImagesCatalog(cache, { keyPrefix: 'p', providerId: 'hetzner' }, loader);
      } finally {
        if (previous === undefined) {
          delete process.env['PROVIDER_OS_IMAGES_CACHE_TTL_SECONDS'];
        } else {
          process.env['PROVIDER_OS_IMAGES_CACHE_TTL_SECONDS'] = previous;
        }
      }

      expect(loader).toHaveBeenCalledTimes(1);
      expect(cache.setJson).toHaveBeenCalledWith(expect.any(String), [image], 777);
    });

    it('stores fallback catalogs with the short TTL', async () => {
      const cache = createCache(null);
      const loader = jest.fn().mockResolvedValue({ images: [image], isFallback: true });

      await getOrSetProviderOsImagesCatalog(cache, params, loader);

      expect(PROVIDER_OS_IMAGES_FALLBACK_CACHE_TTL_SECONDS).toBe(300);
      expect(cache.setJson).toHaveBeenCalledWith(expect.any(String), [image], 300);
    });

    it('calls the loader directly without a cache client', async () => {
      const loader = jest.fn().mockResolvedValue({ images: [image], isFallback: true });

      await expect(getOrSetProviderOsImagesCatalog(null, params, loader)).resolves.toEqual([image]);
      await expect(getOrSetProviderOsImagesCatalog(undefined, params, loader)).resolves.toEqual([image]);
      expect(loader).toHaveBeenCalledTimes(2);
    });

    it('does not store results marked as not cacheable', async () => {
      const cache = createCache(null);
      const loader = jest.fn().mockResolvedValue({ images: [image], isFallback: true, cacheable: false });

      await expect(getOrSetProviderOsImagesCatalog(cache, params, loader)).resolves.toEqual([image]);
      expect(cache.setJson).not.toHaveBeenCalled();
    });
  });
});
