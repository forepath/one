import {
  compareOsImageVersions,
  filterOsImageCatalog,
  formatOsImageLabel,
  mergeOsImageCatalogs,
  osImageDisplayLabel,
  osImageIdsMatchingPatterns,
  osImageLabelFromServerMetadata,
  isOsImageCompatible,
  isOsImageCompatibleWithAll,
  matchesOsImagePattern,
  normalizeAllowedOsImages,
  normalizeOsImageByProvider,
  normalizeOsImagePatterns,
  parseOsImageId,
  pickPreferredOsImage,
  readRequestedOsImage,
  resolveDefaultOsImageForProvider,
  resolveSelectableOsImages,
  sortOsImageIdsNewestFirst,
  splitOsImagePatternInput,
  validateOsImagePattern,
  validateOsImagePatterns,
  type OsImageCatalogEntry,
} from './os-image.utils';

describe('os-image.utils', () => {
  describe('parseOsImageId', () => {
    it('parses canonical ids', () => {
      expect(parseOsImageId('ubuntu-26.04')).toEqual({ distribution: 'ubuntu', version: '26.04' });
      expect(parseOsImageId('debian-12')).toEqual({ distribution: 'debian', version: '12' });
      expect(parseOsImageId('centos-stream-9')).toEqual({ distribution: 'centos-stream', version: '9' });
      expect(parseOsImageId(' Ubuntu-24.04 ')).toEqual({ distribution: 'ubuntu', version: '24.04' });
    });

    it('rejects invalid ids', () => {
      expect(parseOsImageId('ubuntu')).toBeNull();
      expect(parseOsImageId('ubuntu-')).toBeNull();
      expect(parseOsImageId('26.04')).toBeNull();
      expect(parseOsImageId('ubuntu-26-04-x64')).toBeNull();
      expect(parseOsImageId(42)).toBeNull();
    });
  });

  it('compares versions numerically per segment', () => {
    expect(compareOsImageVersions('22.04', '24.04')).toBe(-1);
    expect(compareOsImageVersions('9', '12')).toBe(-1);
    expect(compareOsImageVersions('26.04', '26.04')).toBe(0);
    expect(compareOsImageVersions('26.10', '26.04')).toBe(1);
    expect(compareOsImageVersions('12', '12.0')).toBe(0);
  });

  describe('validateOsImagePattern', () => {
    it('accepts ids, globs and comparators', () => {
      for (const pattern of [
        'ubuntu-26.04',
        'ubuntu-*',
        'ubuntu-2?.04',
        '*',
        'ubuntu>=24.04',
        'debian<13',
        'debian=12',
      ]) {
        expect(validateOsImagePattern(pattern)).toBeNull();
      }
    });

    it('rejects malformed entries', () => {
      expect(validateOsImagePattern('')).not.toBeNull();
      expect(validateOsImagePattern('ubuntu >= 24.04')).not.toBeNull();
      expect(validateOsImagePattern('ubuntu>=')).not.toBeNull();
      expect(validateOsImagePattern('(ubuntu)+')).not.toBeNull();
      expect(validateOsImagePattern('a'.repeat(65))).not.toBeNull();
      expect(validateOsImagePattern(1)).not.toBeNull();
    });

    it('validates lists', () => {
      expect(validateOsImagePatterns(undefined)).toBeNull();
      expect(validateOsImagePatterns(['ubuntu-*'])).toBeNull();
      expect(validateOsImagePatterns('ubuntu-*')).not.toBeNull();
      expect(validateOsImagePatterns(['ubuntu-*', 'bad pattern'])).not.toBeNull();
      expect(validateOsImagePatterns(Array.from({ length: 33 }, (_, i) => `ubuntu-${i}`))).not.toBeNull();
    });

    it('normalizes lists', () => {
      expect(normalizeOsImagePatterns([' Ubuntu-* ', 'ubuntu-*', 'bad pattern', 'debian>=12'])).toEqual([
        'ubuntu-*',
        'debian>=12',
      ]);
      expect(normalizeOsImagePatterns(null)).toEqual([]);
    });
  });

  describe('matchesOsImagePattern', () => {
    it('matches exact ids', () => {
      expect(matchesOsImagePattern('ubuntu-26.04', 'ubuntu-26.04')).toBe(true);
      expect(matchesOsImagePattern('ubuntu-26.04', 'ubuntu-24.04')).toBe(false);
    });

    it('matches globs', () => {
      expect(matchesOsImagePattern('ubuntu-26.04', 'ubuntu-*')).toBe(true);
      expect(matchesOsImagePattern('debian-12', 'ubuntu-*')).toBe(false);
      expect(matchesOsImagePattern('ubuntu-24.04', 'ubuntu-2?.04')).toBe(true);
      expect(matchesOsImagePattern('ubuntu-24.10', 'ubuntu-2?.04')).toBe(false);
      expect(matchesOsImagePattern('anything-1', '*')).toBe(true);
      expect(matchesOsImagePattern('ubuntu-26.04', '*-26.04')).toBe(true);
      expect(matchesOsImagePattern('ubuntu-26.04', 'u*t*-2*')).toBe(true);
    });

    it('matches version comparators within the distribution', () => {
      expect(matchesOsImagePattern('ubuntu-22.04', 'ubuntu>=22.04')).toBe(true);
      expect(matchesOsImagePattern('ubuntu-20.04', 'ubuntu>=22.04')).toBe(false);
      expect(matchesOsImagePattern('ubuntu-26.04', 'ubuntu>24.04')).toBe(true);
      expect(matchesOsImagePattern('ubuntu-24.04', 'ubuntu>24.04')).toBe(false);
      expect(matchesOsImagePattern('ubuntu-24.04', 'ubuntu<26.04')).toBe(true);
      expect(matchesOsImagePattern('ubuntu-26.04', 'ubuntu<=26.04')).toBe(true);
      expect(matchesOsImagePattern('debian-12', 'debian=12')).toBe(true);
      expect(matchesOsImagePattern('debian-12', 'ubuntu>=1')).toBe(false);
      expect(matchesOsImagePattern('centos-stream-9', 'centos-stream>=9')).toBe(true);
    });

    it('stays fast on adversarial globs', () => {
      const started = Date.now();

      expect(matchesOsImagePattern(`${'a'.repeat(60)}-1`, `${'*a'.repeat(30)}b`)).toBe(false);
      expect(Date.now() - started).toBeLessThan(100);
    });
  });

  it('treats empty compatibility lists as compatible with everything', () => {
    expect(isOsImageCompatible('debian-12', [])).toBe(true);
    expect(isOsImageCompatible('debian-12', undefined)).toBe(true);
    expect(isOsImageCompatible('debian-12', ['ubuntu-*'])).toBe(false);
    expect(isOsImageCompatibleWithAll('ubuntu-26.04', [['ubuntu>=22.04'], [], ['ubuntu-26.04', 'debian-12']])).toBe(
      true,
    );
    expect(isOsImageCompatibleWithAll('ubuntu-24.04', [['ubuntu>=22.04'], ['ubuntu-26.04']])).toBe(false);
  });

  it('sorts newest first with the default distribution first', () => {
    expect(sortOsImageIdsNewestFirst(['debian-12', 'ubuntu-22.04', 'ubuntu-26.04', 'debian-13', 'alma-9'])).toEqual([
      'ubuntu-26.04',
      'ubuntu-22.04',
      'alma-9',
      'debian-13',
      'debian-12',
    ]);
  });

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
    expect(
      normalizeOsImageByProvider(
        JSON.parse(
          '{"__proto__":"ubuntu-24.04","constructor":"ubuntu-24.04","bad key":"ubuntu-24.04","hetzner":"ubuntu-26.04"}',
        ),
      ),
    ).toEqual({ hetzner: 'ubuntu-26.04' });
  });

  it('resolves the plan default per provider', () => {
    const defaults = { osImage: 'ubuntu-26.04', osImageByProvider: { hetzner: 'ubuntu-24.04' } };

    expect(resolveDefaultOsImageForProvider(defaults, 'hetzner')).toBe('ubuntu-24.04');
    expect(resolveDefaultOsImageForProvider(defaults, 'digital-ocean')).toBe('ubuntu-26.04');
    expect(resolveDefaultOsImageForProvider({}, 'hetzner')).toBeNull();
    expect(resolveDefaultOsImageForProvider(null, null)).toBeNull();
  });

  it('reads the requested image', () => {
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

  describe('frontend helpers', () => {
    it('splits free-form pattern input', () => {
      expect(splitOsImagePatternInput(' Ubuntu>=24.04, debian-*;\nubuntu>=24.04  bad entry ')).toEqual([
        'ubuntu>=24.04',
        'debian-*',
        'bad',
        'entry',
      ]);
      expect(splitOsImagePatternInput('')).toEqual([]);
      expect(splitOsImagePatternInput(null)).toEqual([]);
    });

    it('lists ids matching a compatibility list', () => {
      const ids = ['ubuntu-22.04', 'debian-12', 'ubuntu-26.04', 'ubuntu-24.04'];

      expect(osImageIdsMatchingPatterns(ids, ['ubuntu>=24.04'])).toEqual(['ubuntu-26.04', 'ubuntu-24.04']);
      expect(osImageIdsMatchingPatterns(ids, [])).toEqual([
        'ubuntu-26.04',
        'ubuntu-24.04',
        'ubuntu-22.04',
        'debian-12',
      ]);
    });

    it('labels and merges catalogs', () => {
      const hetzner = [
        {
          id: 'ubuntu-24.04',
          providerImage: 'ubuntu-24.04',
          distribution: 'ubuntu',
          version: '24.04',
          label: 'Ubuntu 24.04 LTS',
          architectures: ['x86'],
        },
      ];
      const digitalOcean = [
        {
          id: 'ubuntu-24.04',
          providerImage: 'ubuntu-24-04-x64',
          distribution: 'ubuntu',
          version: '24.04',
          label: 'Ubuntu 24.04',
          architectures: ['x86'],
        },
        {
          id: 'debian-12',
          providerImage: 'debian-12-x64',
          distribution: 'debian',
          version: '12',
          label: 'Debian 12',
          architectures: ['x86'],
        },
      ];
      const merged = mergeOsImageCatalogs([hetzner, digitalOcean]);

      expect(merged.map((entry) => entry.id)).toEqual(['ubuntu-24.04', 'debian-12']);
      expect(merged[0]?.label).toBe('Ubuntu 24.04 LTS');
      expect(osImageDisplayLabel('debian-12', merged)).toBe('Debian 12');
      expect(osImageDisplayLabel('fedora-41', merged)).toBe('Fedora 41');
    });
  });

  it('labels the operating system of a server from its metadata', () => {
    expect(osImageLabelFromServerMetadata({ osImageName: 'Ubuntu 24.04 LTS', osImage: 'ubuntu-24.04' })).toBe(
      'Ubuntu 24.04 LTS',
    );
    expect(osImageLabelFromServerMetadata({ osImage: 'debian-12' })).toBe('Debian 12');
    expect(osImageLabelFromServerMetadata({})).toBeUndefined();
    expect(osImageLabelFromServerMetadata(undefined)).toBeUndefined();
  });
});
