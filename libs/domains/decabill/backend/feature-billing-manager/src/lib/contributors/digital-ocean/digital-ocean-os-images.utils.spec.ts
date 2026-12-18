import {
  buildDigitalOceanFallbackOsImages,
  digitalOceanImageRefForCanonicalId,
  DIGITAL_OCEAN_OS_IMAGE_FALLBACK_IDS,
  mapDigitalOceanOsImages,
} from './digital-ocean-os-images.utils';

describe('digital-ocean-os-images.utils', () => {
  describe('mapDigitalOceanOsImages', () => {
    it('maps distribution images and parses versions from names', () => {
      const result = mapDigitalOceanOsImages([
        {
          slug: 'ubuntu-26-04-x64',
          distribution: 'Ubuntu',
          name: '26.04 (LTS) x64',
          regions: ['fra1', 'nyc3', ''],
          status: 'available',
          public: true,
          type: 'base',
        },
        { slug: 'debian-12-x64', distribution: 'Debian', name: '12 x64' },
      ]);

      expect(result).toEqual([
        {
          id: 'ubuntu-26.04',
          providerImage: 'ubuntu-26-04-x64',
          distribution: 'ubuntu',
          version: '26.04',
          label: 'Ubuntu 26.04 (LTS) x64',
          architectures: ['x86'],
          regions: ['fra1', 'nyc3'],
        },
        {
          id: 'debian-12',
          providerImage: 'debian-12-x64',
          distribution: 'debian',
          version: '12',
          label: 'Debian 12 x64',
          architectures: ['x86'],
        },
      ]);
    });

    it('handles multi-word distributions and trailing dots', () => {
      const [image] = mapDigitalOceanOsImages([
        { slug: 'centos-stream-9-x64', distribution: 'CentOS Stream', name: '9. x64' },
      ]);

      expect(image).toMatchObject({ id: 'centos-stream-9', distribution: 'centos-stream', version: '9' });
    });

    it('keeps the first image per canonical id', () => {
      const result = mapDigitalOceanOsImages([
        { slug: 'ubuntu-24-04-x64', distribution: 'Ubuntu', name: '24.04 (LTS) x64' },
        { slug: 'ubuntu-24-04-x64-legacy', distribution: 'Ubuntu', name: '24.04 x64' },
      ]);

      expect(result).toHaveLength(1);
      expect(result[0].providerImage).toBe('ubuntu-24-04-x64');
    });

    it('skips unavailable, private, slug-less and unparsable images', () => {
      expect(
        mapDigitalOceanOsImages([
          { slug: 'ubuntu-24-04-x64', distribution: 'Ubuntu', name: '24.04 x64', status: 'deleted' },
          { slug: 'ubuntu-24-04-x64', distribution: 'Ubuntu', name: '24.04 x64', public: false },
          { slug: null, distribution: 'Ubuntu', name: '24.04 x64' },
          { slug: '  ', distribution: 'Ubuntu', name: '24.04 x64' },
          { slug: 'ubuntu-latest', distribution: 'Ubuntu', name: 'Latest' },
          { slug: 'mystery', distribution: null, name: '12 x64' },
        ]),
      ).toEqual([]);
    });

    it('leaves architectures empty for non-x64 slugs and omits empty regions', () => {
      const [image] = mapDigitalOceanOsImages([{ slug: 'fedora-41', distribution: 'Fedora', name: '41', regions: [] }]);

      expect(image.architectures).toEqual([]);
      expect(image).not.toHaveProperty('regions');
    });
  });

  describe('digitalOceanImageRefForCanonicalId', () => {
    it('maps canonical ids to slugs', () => {
      expect(digitalOceanImageRefForCanonicalId('ubuntu-26.04')).toBe('ubuntu-26-04-x64');
      expect(digitalOceanImageRefForCanonicalId('debian-12')).toBe('debian-12-x64');
      expect(digitalOceanImageRefForCanonicalId('centos-stream-9')).toBe('centos-stream-9-x64');
    });

    it('returns invalid ids unchanged', () => {
      expect(digitalOceanImageRefForCanonicalId('ubuntu-26-04-x64')).toBe('ubuntu-26-04-x64');
    });
  });

  describe('buildDigitalOceanFallbackOsImages', () => {
    it('builds the static Ubuntu fallback catalog with slugs', () => {
      const fallback = buildDigitalOceanFallbackOsImages();

      expect(fallback.map((image) => image.id)).toEqual([...DIGITAL_OCEAN_OS_IMAGE_FALLBACK_IDS]);
      expect(fallback.map((image) => image.providerImage)).toEqual([
        'ubuntu-26-04-x64',
        'ubuntu-24-04-x64',
        'ubuntu-22-04-x64',
      ]);
      expect(fallback[2]).toEqual({
        id: 'ubuntu-22.04',
        providerImage: 'ubuntu-22-04-x64',
        distribution: 'ubuntu',
        version: '22.04',
        label: 'Ubuntu 22.04',
        architectures: ['x86'],
      });
    });
  });
});
