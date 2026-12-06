import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { discoverLocalesFromDirectory, matchAcceptLanguage, resolveLocaleFromRequest } from './locales';

const silent = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };

describe('discoverLocalesFromDirectory', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'locales-'));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('lists the locale folders, sorted, ignoring files', () => {
    mkdirSync(join(root, 'en'));
    mkdirSync(join(root, 'de'));
    writeFileSync(join(root, '3rdpartylicenses.txt'), '');

    expect(discoverLocalesFromDirectory(root, { defaultLocale: 'en', logger: silent })).toEqual(['de', 'en']);
  });

  it('applies the folder check (delegating server: only folders holding server.mjs)', () => {
    for (const locale of ['en', 'de']) {
      mkdirSync(join(root, locale));
      writeFileSync(join(root, locale, 'server.mjs'), '');
    }

    mkdirSync(join(root, 'browser'));

    expect(
      discoverLocalesFromDirectory(root, {
        defaultLocale: 'en',
        isLocaleDirectory: (dir) => dir.endsWith('en') || dir.endsWith('de'),
        logger: silent,
      }),
    ).toEqual(['de', 'en']);
  });

  it('falls back to the default locale for a missing or empty build directory', () => {
    expect(discoverLocalesFromDirectory(join(root, 'missing'), { defaultLocale: 'de', logger: silent })).toEqual([
      'de',
    ]);
    expect(discoverLocalesFromDirectory(root, { defaultLocale: 'en', logger: silent })).toEqual(['en']);
  });
});

describe('resolveLocaleFromRequest', () => {
  const locales = ['de', 'en'];
  const germanBrowser = 'de-DE,de;q=0.9,en-US;q=0.8,en;q=0.7';

  it('prefers the URL prefix over Accept-Language (language switcher target)', () => {
    expect(
      resolveLocaleFromRequest({ url: '/de/pricing?x=1', headers: { 'accept-language': 'en-US,en' } }, locales, 'en'),
    ).toBe('de');
    expect(
      resolveLocaleFromRequest({ url: '/en/docs', headers: { 'accept-language': germanBrowser } }, locales, 'en'),
    ).toBe('en');
  });

  it('uses the preferred Accept-Language without a prefix, then the default', () => {
    expect(
      resolveLocaleFromRequest({ url: '/pricing', headers: { 'accept-language': germanBrowser } }, locales, 'en'),
    ).toBe('de');
    expect(resolveLocaleFromRequest({ url: '/pricing', headers: {} }, locales, 'en')).toBe('en');
  });

  it('ignores prefixes that are not available locales', () => {
    expect(resolveLocaleFromRequest({ url: '/fr/pricing', headers: {} }, locales, 'en')).toBe('en');
  });
});

describe('matchAcceptLanguage', () => {
  // Discovery returns locales sorted (de before en): the visitor's preference must win, not that order.
  const locales = ['de', 'en'];

  it('picks the most preferred available language, not the first available locale', () => {
    expect(matchAcceptLanguage('en-US,en;q=0.9,de;q=0.8', locales)).toBe('en');
    expect(matchAcceptLanguage('de-DE,de;q=0.9,en-US;q=0.8,en;q=0.7', locales)).toBe('de');
  });

  it('honours q-values over header order and skips q=0', () => {
    expect(matchAcceptLanguage('de;q=0.5,en;q=0.8', locales)).toBe('en');
    expect(matchAcceptLanguage('en;q=0,de;q=0.1', locales)).toBe('de');
  });

  it('matches region tags case-insensitively, falling through unknown languages', () => {
    expect(matchAcceptLanguage('fr-FR,fr;q=0.9,DE-at;q=0.5', locales)).toBe('de');
    expect(matchAcceptLanguage('fr-FR,*;q=0.5', locales)).toBeNull();
  });

  it('does not match substrings of other tags', () => {
    expect(matchAcceptLanguage('ben,den', locales)).toBeNull();
  });

  it('handles empty and repeated headers', () => {
    expect(matchAcceptLanguage(undefined, locales)).toBeNull();
    expect(matchAcceptLanguage('', locales)).toBeNull();
    expect(matchAcceptLanguage(['fr', 'en-GB'], locales)).toBe('en');
  });
});
