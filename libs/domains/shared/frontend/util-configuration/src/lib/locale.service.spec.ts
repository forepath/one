import { LOCALE_ID, PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ENVIRONMENT } from './environment.token';
import { getLocaleLabel, LocaleService } from './locale.service';
import { SUPPORTED_LOCALES } from './supported-locales';

function createService(locales: string[], localeId = 'en', platform = 'browser'): LocaleService {
  TestBed.configureTestingModule({
    providers: [
      LocaleService,
      { provide: ENVIRONMENT, useValue: {} },
      { provide: SUPPORTED_LOCALES, useValue: locales },
      { provide: LOCALE_ID, useValue: localeId },
      { provide: PLATFORM_ID, useValue: platform },
    ],
  });

  return TestBed.inject(LocaleService);
}

describe('LocaleService', () => {
  it('offers the locales of the build with their native names', () => {
    expect(createService(['en', 'de']).getAvailableLocales()).toEqual([
      { code: 'en', label: 'English' },
      { code: 'de', label: 'Deutsch' },
    ]);
  });

  it('falls back to the active locale when the build declares none', () => {
    expect(createService([], 'de-DE').getAvailableLocales()).toEqual([{ code: 'de', label: 'Deutsch' }]);
  });

  it('uses the first build locale during server rendering', () => {
    expect(createService(['en', 'de'], 'de', 'server').getCurrentLocale()).toBe('en');
  });

  it('builds language switch URLs for any build locale', () => {
    const service = createService(['en', 'de', 'fr']);

    expect(service.getLanguageSwitchUrl('fr')).toBe(`${window.location.origin}/fr/`);
  });
});

describe('getLocaleLabel', () => {
  it('names unknown locales via Intl, falling back to the code', () => {
    expect(getLocaleLabel('fr')).toBe('Français');
    expect(getLocaleLabel('zz')).toBe('zz');
  });
});
