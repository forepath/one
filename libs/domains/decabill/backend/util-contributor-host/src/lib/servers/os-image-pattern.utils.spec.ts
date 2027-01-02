import {
  parseOsImageId,
  compareOsImageVersions,
  validateOsImagePattern,
  normalizeOsImagePatterns,
  validateOsImagePatterns,
  matchesOsImagePattern,
  isOsImageCompatible,
  isOsImageCompatibleWithAll,
  sortOsImageIdsNewestFirst,
} from './os-image-pattern.utils';

describe('os-image-pattern.utils', () => {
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
});
