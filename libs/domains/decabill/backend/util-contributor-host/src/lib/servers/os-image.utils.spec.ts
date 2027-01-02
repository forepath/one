import { DEFAULT_OS_IMAGE_ID } from './constants/os-image.constants';
import type { OsImageCatalogEntry } from './os-image.types';
import {
  pickPreferredOsImage,
  normalizeAllowedOsImages,
  normalizeOsImageByProvider,
  resolveDefaultOsImageForProvider,
  stripOsImageFromRequestedConfig,
  stripOsImageInternalKeysFromConfig,
  readRequestedOsImage,
  filterOsImageCatalog,
  resolveSelectableOsImages,
  formatOsImageLabel,
  resolveProvisioningImageRef,
  normalizeOsImageProviderConfigDefaults,
  validateAllowedOsImages,
  allowedOsImagesEqual,
  resolveProvisioningOsImageConfig,
  sameOsImagePatterns,
} from './os-image.utils';

describe('os-image.utils', () => {
  describe('pickPreferredOsImage', () => {
    it('keeps the preferred id when selectable', () => {
      expect(pickPreferredOsImage(['ubuntu-26.04', 'ubuntu-24.04'], 'ubuntu-24.04')).toBe('ubuntu-24.04');
    });

    it('falls back to the newest of the preferred distribution', () => {
      expect(pickPreferredOsImage(['ubuntu-26.04', 'debian-13', 'debian-12'], 'debian-11')).toBe('debian-13');
    });

    it('falls back to the newest of the default distribution', () => {
      expect(pickPreferredOsImage(['debian-12', 'ubuntu-24.04', 'ubuntu-26.04'], null)).toBe('ubuntu-26.04');
      expect(pickPreferredOsImage(['debian-12', 'debian-13'], 'ubuntu-26.04')).toBe('debian-13');
    });

    it('returns null without candidates', () => {
      expect(pickPreferredOsImage([], 'ubuntu-26.04')).toBeNull();
    });
  });

  it('normalizes allowed ids and provider defaults', () => {
    expect(normalizeAllowedOsImages(['ubuntu-26.04', ' UBUNTU-26.04', 'ubuntu-*', 'debian-12', 1])).toEqual([
      'ubuntu-26.04',
      'debian-12',
    ]);
    expect(normalizeOsImageByProvider({ hetzner: 'ubuntu-24.04', ' ': 'debian-12', 'digital-ocean': 'bad' })).toEqual({
      hetzner: 'ubuntu-24.04',
    });
    expect(normalizeOsImageByProvider(['ubuntu-24.04'])).toEqual({});
  });

  it('never writes prototype-related or malformed provider keys', () => {
    const input = JSON.parse(
      '{"__proto__":"ubuntu-24.04","constructor":"ubuntu-24.04","bad key":"ubuntu-24.04","hetzner":"ubuntu-26.04"}',
    );
    const normalized = normalizeOsImageByProvider(input);

    expect(normalized).toEqual({ hetzner: 'ubuntu-26.04' });
    expect(Object.getPrototypeOf(normalized)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
  });

  it('resolves the plan default per provider', () => {
    const defaults = { osImage: 'ubuntu-26.04', osImageByProvider: { hetzner: 'ubuntu-24.04' } };

    expect(resolveDefaultOsImageForProvider(defaults, 'hetzner')).toBe('ubuntu-24.04');
    expect(resolveDefaultOsImageForProvider(defaults, 'digital-ocean')).toBe('ubuntu-26.04');
    expect(resolveDefaultOsImageForProvider({}, 'hetzner')).toBeNull();
    expect(resolveDefaultOsImageForProvider(null, null)).toBeNull();
  });

  it('strips image keys', () => {
    expect(
      stripOsImageFromRequestedConfig({ osImage: 'ubuntu-26.04', osImageProviderRef: 'x', serverType: 'cx22' }),
    ).toEqual({ serverType: 'cx22' });

    const config: Record<string, unknown> = { osImage: 'a', osImageByProvider: {}, osImageProviderRef: 'b' };

    stripOsImageInternalKeysFromConfig(config);
    expect(config).toEqual({ osImage: 'a' });
    expect(readRequestedOsImage({ osImage: ' Ubuntu-26.04 ' })).toBe('ubuntu-26.04');
    expect(readRequestedOsImage({ osImage: 'ubuntu' })).toBeNull();
  });

  it('filters the catalog by architecture, region and deprecation', () => {
    const catalog: OsImageCatalogEntry[] = [
      {
        id: 'ubuntu-26.04',
        providerImage: 'ubuntu-26.04',
        distribution: 'ubuntu',
        version: '26.04',
        label: 'Ubuntu 26.04',
        architectures: ['x86', 'arm'],
      },
      {
        id: 'ubuntu-20.04',
        providerImage: 'ubuntu-20.04',
        distribution: 'ubuntu',
        version: '20.04',
        label: 'Ubuntu 20.04',
        architectures: ['x86'],
        deprecated: true,
      },
      {
        id: 'debian-12',
        providerImage: 'debian-12',
        distribution: 'debian',
        version: '12',
        label: 'Debian 12',
        architectures: ['x86'],
        regions: ['fra1'],
      },
    ];

    expect(filterOsImageCatalog(catalog, { architecture: 'arm' }).map((entry) => entry.id)).toEqual(['ubuntu-26.04']);
    expect(filterOsImageCatalog(catalog, { region: 'nyc1' }).map((entry) => entry.id)).toEqual(['ubuntu-26.04']);
    expect(filterOsImageCatalog(catalog, { region: 'fra1' }).map((entry) => entry.id)).toEqual([
      'ubuntu-26.04',
      'debian-12',
    ]);
  });

  describe('resolveSelectableOsImages', () => {
    const catalogIds = ['ubuntu-22.04', 'ubuntu-24.04', 'ubuntu-26.04', 'debian-12'];

    it('intersects catalog, allow-list and compatibility', () => {
      expect(
        resolveSelectableOsImages({
          catalogIds,
          allowedOsImages: ['ubuntu-24.04', 'ubuntu-26.04', 'debian-12'],
          restrictToAllowed: true,
          compatibilityLists: [['ubuntu>=22.04'], ['ubuntu-26.04', 'debian-*']],
        }),
      ).toEqual(['ubuntu-26.04']);
    });

    it('treats an empty allow-list as every image', () => {
      expect(
        resolveSelectableOsImages({
          catalogIds,
          allowedOsImages: [],
          restrictToAllowed: true,
          compatibilityLists: [['ubuntu>=24.04']],
        }),
      ).toEqual(['ubuntu-26.04', 'ubuntu-24.04']);
    });

    it('ignores the allow-list when selection is disabled', () => {
      expect(
        resolveSelectableOsImages({
          catalogIds,
          allowedOsImages: ['debian-12'],
          restrictToAllowed: false,
          compatibilityLists: [],
        }),
      ).toEqual(['ubuntu-26.04', 'ubuntu-24.04', 'ubuntu-22.04', 'debian-12']);
    });
  });

  it('formats labels', () => {
    expect(formatOsImageLabel('ubuntu-26.04')).toBe('Ubuntu 26.04');
    expect(formatOsImageLabel('centos-stream-9')).toBe('Centos Stream 9');
    expect(formatOsImageLabel('weird')).toBe('weird');
  });

  describe('resolveProvisioningImageRef', () => {
    const mapToDigitalOcean = (id: string) => `${id.replace(/\./g, '-')}-x64`;

    it('prefers a well-formed stored provider reference (normalized)', () => {
      expect(
        resolveProvisioningImageRef(
          { osImage: 'ubuntu-24.04', osImageProviderRef: ' Ubuntu-24-04-X64 ' },
          mapToDigitalOcean,
          'fallback',
        ),
      ).toBe('ubuntu-24-04-x64');
    });

    it('maps the canonical id when no reference is stored', () => {
      expect(resolveProvisioningImageRef({ osImage: 'Debian-12' }, mapToDigitalOcean, 'fallback')).toBe(
        'debian-12-x64',
      );
    });

    it('never forwards a malformed reference and falls back to the mapped canonical id', () => {
      expect(
        resolveProvisioningImageRef(
          { osImage: 'ubuntu-24.04', osImageProviderRef: 'ubuntu 24.04; rm -rf /' },
          mapToDigitalOcean,
          'fallback',
        ),
      ).toBe('ubuntu-24-04-x64');
      expect(
        resolveProvisioningImageRef({ osImageProviderRef: `a${'b'.repeat(100)}` }, mapToDigitalOcean, 'fallback'),
      ).toBe('fallback');
      expect(resolveProvisioningImageRef({ osImageProviderRef: 42 }, mapToDigitalOcean, 'fallback')).toBe('fallback');
    });

    it('falls back when the image is invalid or the mapping is malformed', () => {
      expect(resolveProvisioningImageRef({}, mapToDigitalOcean, 'fallback')).toBe('fallback');
      expect(resolveProvisioningImageRef({ osImage: 'not an image' }, mapToDigitalOcean, 'fallback')).toBe('fallback');
      expect(resolveProvisioningImageRef({ osImage: 'ubuntu-24.04' }, () => 'Bad Ref!', 'fallback')).toBe('fallback');
    });
  });

  describe('resolveProvisioningOsImageConfig', () => {
    it('returns nothing for providers without OS image support', () => {
      expect(resolveProvisioningOsImageConfig({ osImage: 'ubuntu-24.04', osImageProviderRef: 'x' }, false)).toEqual({});
    });

    it('returns the stored image and reference', () => {
      expect(
        resolveProvisioningOsImageConfig({ osImage: 'debian-12', osImageProviderRef: ' debian-12-x64 ' }, true),
      ).toEqual({ osImage: 'debian-12', osImageProviderRef: 'debian-12-x64' });
    });

    it('omits an empty reference', () => {
      expect(resolveProvisioningOsImageConfig({ osImage: 'debian-12', osImageProviderRef: '  ' }, true)).toEqual({
        osImage: 'debian-12',
      });
    });

    it('defaults items without an image and drops a reference that belongs to no stored image', () => {
      expect(resolveProvisioningOsImageConfig({}, true)).toEqual({ osImage: DEFAULT_OS_IMAGE_ID });
      expect(
        resolveProvisioningOsImageConfig({ osImage: 'garbage', osImageProviderRef: 'debian-12-x64' }, true),
      ).toEqual({ osImage: DEFAULT_OS_IMAGE_ID });
    });
  });

  describe('normalizeOsImageProviderConfigDefaults', () => {
    it('normalizes osImage and osImageByProvider and keeps other keys', () => {
      expect(
        normalizeOsImageProviderConfigDefaults({
          region: 'fsn1',
          osImage: ' Ubuntu-24.04 ',
          osImageByProvider: { hetzner: 'Debian-12', 'digital-ocean': '' },
        }),
      ).toEqual({
        defaults: { region: 'fsn1', osImage: 'ubuntu-24.04', osImageByProvider: { hetzner: 'debian-12' } },
      });
    });

    it('removes empty values and the server-resolved provider reference', () => {
      expect(
        normalizeOsImageProviderConfigDefaults({
          osImage: '',
          osImageByProvider: { hetzner: null },
          osImageProviderRef: 'ubuntu-26-04-x64',
          serverType: 'cx22',
        }),
      ).toEqual({ defaults: { serverType: 'cx22' } });
      expect(normalizeOsImageProviderConfigDefaults({ osImage: null, osImageByProvider: null })).toEqual({
        defaults: {},
      });
    });

    it('does not mutate the input', () => {
      const input = { osImage: 'UBUNTU-24.04', osImageProviderRef: 'x' };

      normalizeOsImageProviderConfigDefaults(input);

      expect(input).toEqual({ osImage: 'UBUNTU-24.04', osImageProviderRef: 'x' });
    });

    it('returns errors for malformed values', () => {
      expect(normalizeOsImageProviderConfigDefaults({ osImage: 'ubuntu' })).toEqual({
        error: 'providerConfigDefaults.osImage "ubuntu" is not a valid OS image id',
      });
      expect(normalizeOsImageProviderConfigDefaults({ osImageByProvider: ['ubuntu-24.04'] })).toEqual({
        error: 'providerConfigDefaults.osImageByProvider must be an object',
      });
      expect(normalizeOsImageProviderConfigDefaults({ osImageByProvider: 'ubuntu-24.04' })).toEqual({
        error: 'providerConfigDefaults.osImageByProvider must be an object',
      });
      expect(normalizeOsImageProviderConfigDefaults({ osImageByProvider: { hetzner: 'ubuntu-26-04-x64' } })).toEqual({
        error: 'osImageByProvider.hetzner "ubuntu-26-04-x64" is not a valid OS image id',
      });
    });
  });

  describe('validateAllowedOsImages', () => {
    it('accepts missing values and canonical ids', () => {
      expect(validateAllowedOsImages(undefined)).toBeNull();
      expect(validateAllowedOsImages(null)).toBeNull();
      expect(validateAllowedOsImages([])).toBeNull();
      expect(validateAllowedOsImages(['ubuntu-26.04', 'Debian-12'])).toBeNull();
    });

    it('rejects non-arrays, patterns and provider references', () => {
      expect(validateAllowedOsImages('ubuntu-26.04')).toBe('allowedOsImages must be an array');
      expect(validateAllowedOsImages(['ubuntu-26.04', 'ubuntu-*'])).toBe(
        'allowedOsImages entry "ubuntu-*" is not a valid OS image id',
      );
      expect(validateAllowedOsImages(['ubuntu>=24.04'])).toBe(
        'allowedOsImages entry "ubuntu>=24.04" is not a valid OS image id',
      );
      expect(validateAllowedOsImages(['ubuntu-26-04-x64'])).toContain('ubuntu-26-04-x64');
      expect(validateAllowedOsImages([42])).toBe('allowedOsImages entry "42" is not a valid OS image id');
    });
  });

  describe('allowedOsImagesEqual', () => {
    it('ignores order and duplicates', () => {
      expect(allowedOsImagesEqual(['ubuntu-24.04', 'debian-12'], ['debian-12', 'ubuntu-24.04', 'debian-12'])).toBe(
        true,
      );
      expect(allowedOsImagesEqual([], [])).toBe(true);
    });

    it('detects differences', () => {
      expect(allowedOsImagesEqual(['ubuntu-24.04'], ['ubuntu-24.04', 'debian-12'])).toBe(false);
      expect(allowedOsImagesEqual(['ubuntu-24.04'], ['ubuntu-26.04'])).toBe(false);
      expect(allowedOsImagesEqual([], ['ubuntu-26.04'])).toBe(false);
    });
  });

  describe('sameOsImagePatterns', () => {
    it('compares normalized lists order-insensitively', () => {
      expect(sameOsImagePatterns(['Ubuntu>=24.04', ' debian-* '], ['debian-*', 'ubuntu>=24.04'])).toBe(true);
      expect(sameOsImagePatterns(['ubuntu-*', 'ubuntu-*'], ['UBUNTU-*'])).toBe(true);
    });

    it('detects differences and ignores invalid entries', () => {
      expect(sameOsImagePatterns(['ubuntu-*'], ['ubuntu>=24.04'])).toBe(false);
      expect(sameOsImagePatterns(['ubuntu-*', 'not valid!'], ['ubuntu-*'])).toBe(true);
      expect(sameOsImagePatterns([], ['ubuntu-*'])).toBe(false);
    });
  });
});
