import { DOCUMENT } from '@angular/common';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SUPPORTED_LOCALES } from '@forepath/shared/frontend/util-configuration';

import { resolveActiveLocale } from './active-locale';
import { localizeSiteUrl, LocalizedSiteUrlPipe } from './localized-site-url.pipe';

describe('localizeSiteUrl', () => {
  const locales = ['en', 'de'];

  it('puts the locale in front of the path, replacing an existing locale segment', () => {
    expect(localizeSiteUrl('https://docs.agenstra.com/docs/getting-started', 'de', locales)).toBe(
      'https://docs.agenstra.com/de/docs/getting-started',
    );
    expect(localizeSiteUrl('https://docs.agenstra.com/en/docs/x?y=1#z', 'de', locales)).toBe(
      'https://docs.agenstra.com/de/docs/x?y=1#z',
    );
    expect(localizeSiteUrl('https://docs.agenstra.com', 'en', locales)).toBe('https://docs.agenstra.com/en/');
  });

  it('leaves non-http URLs and a missing locale alone', () => {
    expect(localizeSiteUrl('javascript:alert(1)', 'de', locales)).toBe('javascript:alert(1)');
    expect(localizeSiteUrl('/relative', 'de', locales)).toBe('/relative');
    expect(localizeSiteUrl('https://docs.agenstra.com/docs', null, locales)).toBe('https://docs.agenstra.com/docs');
  });
});

describe('resolveActiveLocale', () => {
  function docWithBase(href: string | null): Pick<Document, 'querySelector'> {
    return { querySelector: () => (href === null ? null : ({ getAttribute: () => href } as unknown as Element)) };
  }

  it('prefers a known base href segment, then LOCALE_ID and its language', () => {
    expect(resolveActiveLocale(docWithBase('/de/'), 'en', ['en', 'de'])).toBe('de');
    expect(resolveActiveLocale(docWithBase('/'), 'de-DE', ['en', 'de'])).toBe('de');
    expect(resolveActiveLocale(docWithBase('/xx/'), 'fr', ['en', 'de'])).toBeNull();
    expect(resolveActiveLocale(docWithBase(null), 'en', ['en'])).toBe('en');
  });
});

describe('LocalizedSiteUrlPipe', () => {
  it('links in the locale of the current build', () => {
    const base = document.createElement('base');

    base.setAttribute('href', '/de/');
    document.head.appendChild(base);

    try {
      TestBed.configureTestingModule({
        providers: [
          LocalizedSiteUrlPipe,
          { provide: LOCALE_ID, useValue: 'en' },
          { provide: SUPPORTED_LOCALES, useValue: ['en', 'de'] },
          { provide: DOCUMENT, useValue: document },
        ],
      });

      expect(TestBed.inject(LocalizedSiteUrlPipe).transform('https://docs.decabill.com/docs/getting-started')).toBe(
        'https://docs.decabill.com/de/docs/getting-started',
      );
    } finally {
      base.remove();
    }
  });
});
