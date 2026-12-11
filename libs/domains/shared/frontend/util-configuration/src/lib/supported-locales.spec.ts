import { TestBed } from '@angular/core/testing';

import { normalizeSupportedLocales, readBuildSupportedLocales, SUPPORTED_LOCALES } from './supported-locales';

describe('normalizeSupportedLocales', () => {
  it('lowercases, validates and de-duplicates locale codes in order', () => {
    expect(normalizeSupportedLocales(['en', 'DE', 'en', 'pt-BR', '', 'x', '../evil', 42, null])).toEqual([
      'en',
      'de',
      'pt-br',
    ]);
  });

  it('is empty for missing input', () => {
    expect(normalizeSupportedLocales(undefined)).toEqual([]);
  });
});

describe('SUPPORTED_LOCALES', () => {
  afterEach(() => {
    delete (globalThis as { NG_SUPPORTED_LOCALES?: unknown }).NG_SUPPORTED_LOCALES;
  });

  it('is empty when the build does not define NG_SUPPORTED_LOCALES', () => {
    expect(readBuildSupportedLocales()).toEqual([]);
    expect(TestBed.inject(SUPPORTED_LOCALES)).toEqual([]);
  });

  it('reads the build define', () => {
    (globalThis as { NG_SUPPORTED_LOCALES?: unknown }).NG_SUPPORTED_LOCALES = ['en', 'de'];

    expect(readBuildSupportedLocales()).toEqual(['en', 'de']);
  });
});
