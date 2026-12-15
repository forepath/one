import {
  buildHetznerFallbackOsImages,
  hetznerImageRefForCanonicalId,
  HETZNER_OS_IMAGE_FALLBACK_IDS,
  mapHetznerOsImages,
} from './hetzner-os-images.utils';

describe('hetzner-os-images.utils', () => {
  describe('mapHetznerOsImages', () => {
    it('maps system images and merges architectures per canonical id', () => {
      const result = mapHetznerOsImages([
        {
          name: 'ubuntu-24.04',
          description: 'Ubuntu 24.04',
          os_flavor: 'ubuntu',
          os_version: '24.04',
          architecture: 'x86',
          type: 'system',
          status: 'available',
          deprecated: null,
        },
        { name: 'ubuntu-24.04', os_flavor: 'ubuntu', os_version: '24.04', architecture: 'ARM', type: 'system' },
        { name: 'debian-12', os_flavor: 'debian', os_version: '12', architecture: 'x86' },
      ]);

      expect(result).toEqual([
        {
          id: 'ubuntu-24.04',
          providerImage: 'ubuntu-24.04',
          distribution: 'ubuntu',
          version: '24.04',
          label: 'Ubuntu 24.04',
          architectures: ['x86', 'arm'],
          deprecated: false,
        },
        {
          id: 'debian-12',
          providerImage: 'debian-12',
          distribution: 'debian',
          version: '12',
          label: 'Debian 12',
          architectures: ['x86'],
          deprecated: false,
        },
      ]);
    });

    it('does not duplicate an architecture', () => {
      const [image] = mapHetznerOsImages([
        { name: 'ubuntu-26.04', architecture: 'x86' },
        { name: 'ubuntu-26.04', architecture: 'x86' },
      ]);

      expect(image.architectures).toEqual(['x86']);
    });

    it('marks an image deprecated only when every architecture variant is deprecated', () => {
      const partly = mapHetznerOsImages([
        { name: 'ubuntu-20.04', architecture: 'x86', deprecated: '2025-01-01T00:00:00Z' },
        { name: 'ubuntu-20.04', architecture: 'arm', deprecated: null },
      ]);
      const partlyReversed = mapHetznerOsImages([
        { name: 'ubuntu-20.04', architecture: 'x86', deprecated: null },
        { name: 'ubuntu-20.04', architecture: 'arm', deprecated: '2025-01-01T00:00:00Z' },
      ]);
      const fully = mapHetznerOsImages([
        { name: 'ubuntu-20.04', architecture: 'x86', deprecated: '2025-01-01T00:00:00Z' },
        { name: 'ubuntu-20.04', architecture: 'arm', deprecated: '2025-01-01T00:00:00Z' },
      ]);

      expect(partly[0].deprecated).toBe(false);
      expect(partlyReversed[0].deprecated).toBe(false);
      expect(fully[0].deprecated).toBe(true);
    });

    it('skips non-system and unavailable images', () => {
      expect(
        mapHetznerOsImages([
          { name: 'ubuntu-24.04', type: 'snapshot' },
          { name: 'ubuntu-24.04', type: 'app' },
          { name: 'debian-12', status: 'creating' },
        ]),
      ).toEqual([]);
    });

    it('derives the canonical id from os_flavor/os_version when the name is not canonical', () => {
      const [image] = mapHetznerOsImages([
        { name: 'rocky-9-custom', os_flavor: 'Rocky', os_version: '9', architecture: 'x86' },
      ]);

      expect(image).toMatchObject({ id: 'rocky-9', providerImage: 'rocky-9-custom', label: 'Rocky 9' });
    });

    it('skips images without name or a resolvable canonical id', () => {
      expect(
        mapHetznerOsImages([
          { name: null, os_flavor: 'ubuntu', os_version: '24.04' },
          { name: 'weird-image' },
          { name: 'other', os_flavor: 'unknown', os_version: null },
        ]),
      ).toEqual([]);
    });

    it('normalizes upper-case canonical names', () => {
      const [image] = mapHetznerOsImages([{ name: 'Ubuntu-26.04', architecture: '' }]);

      expect(image).toMatchObject({ id: 'ubuntu-26.04', providerImage: 'Ubuntu-26.04', architectures: [] });
    });
  });

  describe('fallbacks and refs', () => {
    it('builds the static Ubuntu fallback catalog for both architectures', () => {
      const fallback = buildHetznerFallbackOsImages();

      expect(fallback.map((image) => image.id)).toEqual([...HETZNER_OS_IMAGE_FALLBACK_IDS]);
      expect(fallback[0]).toEqual({
        id: 'ubuntu-26.04',
        providerImage: 'ubuntu-26.04',
        distribution: 'ubuntu',
        version: '26.04',
        label: 'Ubuntu 26.04',
        architectures: ['x86', 'arm'],
      });
    });

    it('uses the canonical id as Hetzner image name', () => {
      expect(hetznerImageRefForCanonicalId(' Ubuntu-24.04 ')).toBe('ubuntu-24.04');
    });
  });
});
