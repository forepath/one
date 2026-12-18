import { BadRequestException } from '@nestjs/common';
import axios from 'axios';

import { DigitalOceanCatalogService } from './digital-ocean-catalog.service';
import { buildDigitalOceanFallbackOsImages } from './digital-ocean-os-images.utils';

jest.mock('axios');

const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('DigitalOceanCatalogService', () => {
  const originalEnv = process.env;

  function createCache(cached: unknown = null) {
    return {
      getJson: jest.fn().mockResolvedValue(cached),
      setJson: jest.fn().mockResolvedValue(true),
    };
  }

  beforeEach(() => {
    jest.resetAllMocks();
    process.env = { ...originalEnv, DIGITALOCEAN_API_TOKEN: 'test-token' };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe('getServerTypes', () => {
    it('marks every size as x86', async () => {
      mockedAxios.get.mockResolvedValueOnce({
        data: {
          sizes: [
            {
              slug: 's-1vcpu-1gb',
              memory: 1024,
              vcpus: 1,
              disk: 25,
              price_monthly: 6,
              price_hourly: 0.009,
              available: true,
            },
            {
              slug: 's-old',
              memory: 512,
              vcpus: 1,
              disk: 10,
              price_monthly: 4,
              price_hourly: 0.006,
              available: false,
            },
          ],
        },
      });

      const result = await new DigitalOceanCatalogService(createCache() as never).getServerTypes();

      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({ id: 's-1vcpu-1gb', memory: 1, architecture: 'x86' });
    });
  });

  describe('getOsImages', () => {
    it('throws when no API token is configured', async () => {
      delete process.env['DIGITALOCEAN_API_TOKEN'];

      await expect(new DigitalOceanCatalogService(createCache() as never).getOsImages()).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(mockedAxios.get).not.toHaveBeenCalled();
    });

    it('maps distribution images and caches them with the normal TTL', async () => {
      mockedAxios.get.mockResolvedValueOnce({
        data: {
          images: [
            { slug: 'ubuntu-26-04-x64', distribution: 'Ubuntu', name: '26.04 (LTS) x64', regions: ['fra1'] },
            { slug: 'debian-12-x64', distribution: 'Debian', name: '12 x64' },
          ],
        },
      });
      const cache = createCache();
      const result = await new DigitalOceanCatalogService(cache as never).getOsImages({
        DIGITALOCEAN_API_TOKEN: 'override',
      });

      expect(result.map((image) => [image.id, image.providerImage])).toEqual([
        ['ubuntu-26.04', 'ubuntu-26-04-x64'],
        ['debian-12', 'debian-12-x64'],
      ]);
      expect(result[0].regions).toEqual(['fra1']);
      expect(mockedAxios.get).toHaveBeenCalledWith('https://api.digitalocean.com/v2/images', {
        headers: { Authorization: 'Bearer override' },
        params: { type: 'distribution', per_page: 200 },
      });
      expect(cache.setJson).toHaveBeenCalledWith(
        expect.stringMatching(/:provider-os-images:v2:digital-ocean$/),
        result,
        expect.any(Number),
      );
      expect(cache.setJson.mock.calls[0][0]).not.toContain('override');
      expect(cache.setJson.mock.calls[0][2]).not.toBe(300);
    });

    it('returns cached images without calling the API', async () => {
      const cached = buildDigitalOceanFallbackOsImages();

      await expect(new DigitalOceanCatalogService(createCache(cached) as never).getOsImages()).resolves.toEqual(cached);
      expect(mockedAxios.get).not.toHaveBeenCalled();
    });

    it('does not share a fallback caused by rejected credentials through the cache', async () => {
      mockedAxios.get.mockRejectedValueOnce(Object.assign(new Error('unauthorized'), { response: { status: 401 } }));
      const cache = createCache();
      const result = await new DigitalOceanCatalogService(cache as never).getOsImages();

      expect(result).toEqual(buildDigitalOceanFallbackOsImages());
      expect(cache.setJson).not.toHaveBeenCalled();
    });

    it('falls back to the static catalog with the short TTL when the API fails', async () => {
      mockedAxios.get.mockRejectedValueOnce(new Error('unauthorized'));
      const cache = createCache();
      const result = await new DigitalOceanCatalogService(cache as never).getOsImages();

      expect(result).toEqual(buildDigitalOceanFallbackOsImages());
      expect(cache.setJson).toHaveBeenCalledWith(expect.any(String), result, 300);
    });

    it('falls back when the API returns no usable images', async () => {
      mockedAxios.get.mockResolvedValueOnce({ data: {} });

      await expect(new DigitalOceanCatalogService(null as never).getOsImages()).resolves.toEqual(
        buildDigitalOceanFallbackOsImages(),
      );
    });
  });
});
