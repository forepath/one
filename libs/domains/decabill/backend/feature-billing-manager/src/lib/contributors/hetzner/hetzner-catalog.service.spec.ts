import { BadRequestException } from '@nestjs/common';
import axios from 'axios';

import { HetznerCatalogService } from './hetzner-catalog.service';
import { buildHetznerFallbackOsImages } from './hetzner-os-images.utils';

jest.mock('axios');

const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('HetznerCatalogService', () => {
  const originalEnv = process.env;

  function createCache(cached: unknown = null) {
    return {
      getJson: jest.fn().mockResolvedValue(cached),
      setJson: jest.fn().mockResolvedValue(true),
    };
  }

  beforeEach(() => {
    jest.resetAllMocks();
    process.env = { ...originalEnv, HETZNER_API_TOKEN: 'test-token' };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe('getServerTypes', () => {
    it('maps the architecture and skips deprecated types', async () => {
      mockedAxios.get.mockResolvedValueOnce({
        data: {
          server_types: [
            {
              id: 1,
              name: 'cax11',
              description: 'CAX11',
              cores: 2,
              memory: 4,
              disk: 40,
              deprecated: false,
              architecture: 'arm',
              prices: [{ location: 'fsn1', price_monthly: { gross: '3.79' }, price_hourly: { gross: '0.006' } }],
            },
            {
              id: 2,
              name: 'cx22',
              description: 'CX22',
              cores: 2,
              memory: 4,
              disk: 40,
              deprecated: false,
              prices: [],
            },
            {
              id: 3,
              name: 'cx11',
              description: 'CX11',
              cores: 1,
              memory: 2,
              disk: 20,
              deprecated: true,
              architecture: 'x86',
              prices: [],
            },
          ],
        },
      });

      const result = await new HetznerCatalogService(createCache() as never).getServerTypes();

      expect(result.map((type) => type.id)).toEqual(['cax11', 'cx22']);
      expect(result[0]).toMatchObject({ architecture: 'arm', priceMonthly: 3.79, priceHourly: 0.006 });
      expect(result[1]).not.toHaveProperty('architecture');
    });
  });

  describe('getOsImages', () => {
    it('throws when no API token is configured', async () => {
      delete process.env['HETZNER_API_TOKEN'];

      await expect(new HetznerCatalogService(createCache() as never).getOsImages()).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(mockedAxios.get).not.toHaveBeenCalled();
    });

    it('follows pagination, maps system images and caches them with the normal TTL', async () => {
      mockedAxios.get
        .mockResolvedValueOnce({
          data: {
            images: [{ name: 'ubuntu-24.04', description: 'Ubuntu 24.04', architecture: 'x86', type: 'system' }],
            meta: { pagination: { next_page: 2 } },
          },
        })
        .mockResolvedValueOnce({
          data: {
            images: [{ name: 'debian-12', description: 'Debian 12', architecture: 'arm', type: 'system' }],
            meta: { pagination: { next_page: null } },
          },
        });
      const cache = createCache();
      const result = await new HetznerCatalogService(cache as never).getOsImages({ HETZNER_API_TOKEN: 'override' });

      expect(result.map((image) => image.id)).toEqual(['ubuntu-24.04', 'debian-12']);
      expect(mockedAxios.get).toHaveBeenCalledTimes(2);
      expect(mockedAxios.get).toHaveBeenNthCalledWith(1, 'https://api.hetzner.cloud/v1/images', {
        headers: { Authorization: 'Bearer override' },
        params: { type: 'system', status: 'available', per_page: 50, page: 1 },
      });
      expect(mockedAxios.get).toHaveBeenNthCalledWith(
        2,
        'https://api.hetzner.cloud/v1/images',
        expect.objectContaining({ params: expect.objectContaining({ page: 2 }) }),
      );
      expect(cache.setJson).toHaveBeenCalledWith(
        expect.stringMatching(/:provider-os-images:v2:hetzner$/),
        result,
        expect.any(Number),
      );
      expect(cache.setJson.mock.calls[0][0]).not.toContain('override');
      expect(cache.setJson.mock.calls[0][2]).not.toBe(300);
    });

    it('stops paginating after a bounded number of requests', async () => {
      mockedAxios.get.mockResolvedValue({
        data: { images: [{ name: 'ubuntu-24.04', architecture: 'x86' }], meta: { pagination: { next_page: 2 } } },
      });

      await new HetznerCatalogService(createCache() as never).getOsImages();

      expect(mockedAxios.get).toHaveBeenCalledTimes(10);
    });

    it('returns cached images without calling the API', async () => {
      const cached = buildHetznerFallbackOsImages();

      await expect(new HetznerCatalogService(createCache(cached) as never).getOsImages()).resolves.toEqual(cached);
      expect(mockedAxios.get).not.toHaveBeenCalled();
    });

    it('does not share a fallback caused by rejected credentials through the cache', async () => {
      mockedAxios.get.mockRejectedValueOnce(Object.assign(new Error('unauthorized'), { response: { status: 401 } }));
      const cache = createCache();
      const result = await new HetznerCatalogService(cache as never).getOsImages();

      expect(result).toEqual(buildHetznerFallbackOsImages());
      expect(cache.setJson).not.toHaveBeenCalled();
    });

    it('falls back to the static catalog with the short TTL when the API fails', async () => {
      mockedAxios.get.mockRejectedValueOnce(new Error('network down'));
      const cache = createCache();
      const result = await new HetznerCatalogService(cache as never).getOsImages();

      expect(result).toEqual(buildHetznerFallbackOsImages());
      expect(cache.setJson).toHaveBeenCalledWith(expect.any(String), result, 300);
    });

    it('falls back when the API returns no usable images', async () => {
      mockedAxios.get.mockResolvedValueOnce({ data: { images: [{ name: 'snap', type: 'snapshot' }] } });
      const cache = createCache();

      await expect(new HetznerCatalogService(cache as never).getOsImages()).resolves.toEqual(
        buildHetznerFallbackOsImages(),
      );
      expect(cache.setJson).toHaveBeenCalledWith(expect.any(String), expect.any(Array), 300);
    });
  });
});
