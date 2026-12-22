import {
  buildCanonicalUrl,
  buildHreflangAlternates,
  isIndexableRobots,
  normalizeCanonicalOrigin,
  normalizeCanonicalPath,
} from './canonical-url.util';

const LOCALES = ['en', 'de'];

describe('normalizeCanonicalOrigin', () => {
  it('keeps the origin of absolute http(s) URLs', () => {
    expect(normalizeCanonicalOrigin('https://agenstra.com/some/path?x=1')).toBe('https://agenstra.com');
    expect(normalizeCanonicalOrigin('http://localhost:4200')).toBe('http://localhost:4200');
  });

  it('rejects other schemes and garbage', () => {
    expect(normalizeCanonicalOrigin('file:///app/index.html')).toBeNull();
    expect(normalizeCanonicalOrigin('javascript:alert(1)')).toBeNull();
    expect(normalizeCanonicalOrigin('not a url')).toBeNull();
    expect(normalizeCanonicalOrigin(undefined)).toBeNull();
  });
});

describe('normalizeCanonicalPath', () => {
  it('drops query, fragment, trailing and duplicate slashes', () => {
    expect(normalizeCanonicalPath('/pricing/?utm_source=x#plans', LOCALES)).toBe('/pricing');
    expect(normalizeCanonicalPath('//legal//terms/', LOCALES)).toBe('/legal/terms');
  });

  it('removes a leading locale segment', () => {
    expect(normalizeCanonicalPath('/de/pricing', LOCALES)).toBe('/pricing');
    expect(normalizeCanonicalPath('/en', LOCALES)).toBe('/');
    expect(normalizeCanonicalPath('/fr/pricing', LOCALES)).toBe('/fr/pricing');
  });

  it('keeps the root', () => {
    expect(normalizeCanonicalPath('', LOCALES)).toBe('/');
    expect(normalizeCanonicalPath('/?q=1', LOCALES)).toBe('/');
  });
});

describe('buildCanonicalUrl', () => {
  it('prefixes the locale', () => {
    expect(
      buildCanonicalUrl({ origin: 'https://agenstra.com', path: '/cloud', locale: 'de', supportedLocales: LOCALES }),
    ).toBe('https://agenstra.com/de/cloud');
  });

  it('localizes the home URL with a trailing slash, the URL the in-app home links point to', () => {
    expect(
      buildCanonicalUrl({ origin: 'https://agenstra.com', path: '/', locale: 'en', supportedLocales: LOCALES }),
    ).toBe('https://agenstra.com/en/');
    expect(
      buildCanonicalUrl({ origin: 'https://agenstra.com', path: '/de', locale: 'de', supportedLocales: LOCALES }),
    ).toBe('https://agenstra.com/de/');
  });

  it('builds non-localized URLs', () => {
    expect(
      buildCanonicalUrl({ origin: 'https://agenstra.com', path: '/', locale: null, supportedLocales: LOCALES }),
    ).toBe('https://agenstra.com/');
  });

  it('never carries tokens from the query string', () => {
    expect(
      buildCanonicalUrl({
        origin: 'https://console.example.com',
        path: '/reset-password?token=secret&email=a@b.c',
        locale: 'en',
        supportedLocales: LOCALES,
      }),
    ).toBe('https://console.example.com/en/reset-password');
  });

  it('keeps the origin host for protocol-relative looking paths', () => {
    expect(
      buildCanonicalUrl({
        origin: 'https://agenstra.com',
        path: '//evil.example/x',
        locale: null,
        supportedLocales: LOCALES,
      }),
    ).toBe('https://agenstra.com/evil.example/x');
  });

  it('percent-encodes markup in the path', () => {
    expect(
      buildCanonicalUrl({
        origin: 'https://agenstra.com',
        path: '/"><script>',
        locale: null,
        supportedLocales: LOCALES,
      }),
    ).toBe('https://agenstra.com/%22%3E%3Cscript%3E');
  });

  it('returns null for an invalid origin', () => {
    expect(buildCanonicalUrl({ origin: 'file:///x', path: '/', locale: null, supportedLocales: LOCALES })).toBeNull();
  });
});

describe('buildHreflangAlternates', () => {
  it('lists every locale plus x-default', () => {
    expect(buildHreflangAlternates('https://decabill.com', '/de/pricing', LOCALES)).toEqual([
      { hreflang: 'en', href: 'https://decabill.com/en/pricing' },
      { hreflang: 'de', href: 'https://decabill.com/de/pricing' },
      { hreflang: 'x-default', href: 'https://decabill.com/en/pricing' },
    ]);
  });

  it('points x-default at the canonical URL of the first (source) locale, never the unprefixed URL', () => {
    expect(buildHreflangAlternates('https://decabill.com', '/', ['de', 'en'])).toEqual([
      { hreflang: 'de', href: 'https://decabill.com/de/' },
      { hreflang: 'en', href: 'https://decabill.com/en/' },
      { hreflang: 'x-default', href: 'https://decabill.com/de/' },
    ]);
  });

  it('is empty for a single locale', () => {
    expect(buildHreflangAlternates('https://decabill.com', '/', ['en'])).toEqual([]);
  });
});

describe('isIndexableRobots', () => {
  it.each([
    [undefined, true],
    ['index, follow', true],
    ['noindex, follow', false],
    ['NOINDEX,NOFOLLOW', false],
    ['none', false],
  ])('%s → %s', (robots, expected) => {
    expect(isIndexableRobots(robots)).toBe(expected);
  });
});
