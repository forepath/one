import { DOCUMENT } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { LOCALE_ID, PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SUPPORTED_LOCALES } from '@forepath/shared/frontend/util-configuration';
import { DOCS_PAGE_LOCALES, type DocsPageLocalesManifest } from '@forepath/shared/frontend/util-docs-parser';

import { DOCS_PAGE_LOCALES_URL, DocsLocaleService } from './docs-locale.service';

const manifest: DocsPageLocalesManifest = {
  sourceLocale: 'en',
  locales: ['en', 'de'],
  pages: { '/docs': ['en', 'de'], '/docs/untranslated': ['en'] },
};

function setBaseHref(href: string | null): void {
  document.head.querySelectorAll('base').forEach((base) => base.remove());

  if (href !== null) {
    const base = document.createElement('base');

    base.setAttribute('href', href);
    document.head.appendChild(base);
  }
}

function createService(options: {
  baseHref?: string | null;
  localeId?: string;
  platform?: 'browser' | 'server';
  pageLocales?: DocsPageLocalesManifest | null;
}): DocsLocaleService {
  setBaseHref(options.baseHref ?? null);
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: LOCALE_ID, useValue: options.localeId ?? 'en' },
      { provide: SUPPORTED_LOCALES, useValue: ['en', 'de'] },
      { provide: PLATFORM_ID, useValue: options.platform ?? 'browser' },
      { provide: DOCUMENT, useValue: document },
      ...(options.pageLocales !== undefined ? [{ provide: DOCS_PAGE_LOCALES, useValue: options.pageLocales }] : []),
    ],
  });

  return TestBed.inject(DocsLocaleService);
}

describe('DocsLocaleService', () => {
  afterEach(() => setBaseHref(null));

  it('takes the locale from the base href before LOCALE_ID (on-demand SSR shares LOCALE_ID across bundles)', () => {
    expect(createService({ baseHref: '/de/', localeId: 'en' }).locale).toBe('de');
  });

  it('falls back to the LOCALE_ID language, then the first build locale', () => {
    expect(createService({ baseHref: '/', localeId: 'de-DE' }).locale).toBe('de');
    TestBed.resetTestingModule();
    expect(createService({ baseHref: '/', localeId: 'fr' }).locale).toBe('en');
  });

  it('never takes the locale from an unknown base href segment', () => {
    expect(createService({ baseHref: '/../../etc/', localeId: 'en' }).locale).toBe('en');
  });

  it('redirects untranslated pages to the source locale only', () => {
    const service = createService({ baseHref: '/de/', pageLocales: manifest });

    expect(service.fallbackLocaleFor('/docs/untranslated')).toBe('en');
    expect(service.fallbackLocaleFor('/docs')).toBeNull();
    expect(service.fallbackLocaleFor('/docs/unknown')).toBeNull();
    expect(service.localesOf('/docs/untranslated')).toEqual(['en']);
    expect(service.pageExists('/docs/untranslated')).toBe(true);
    expect(service.pageExists('/docs/unknown')).toBe(false);
  });

  it('never redirects in the source locale', () => {
    expect(
      createService({ baseHref: '/en/', pageLocales: manifest }).fallbackLocaleFor('/docs/untranslated'),
    ).toBeNull();
  });

  it('loads the manifest in the browser and tolerates a failing request', async () => {
    const service = createService({ baseHref: '/de/' });
    const http = TestBed.inject(HttpTestingController);
    const done = service.init();

    http.expectOne(DOCS_PAGE_LOCALES_URL).flush(manifest);
    await done;

    expect(service.hasManifest()).toBe(true);
    expect(service.fallbackLocaleFor('/docs/untranslated')).toBe('en');

    TestBed.resetTestingModule();

    const failing = createService({ baseHref: '/de/' });
    const failingDone = failing.init();

    TestBed.inject(HttpTestingController).expectOne(DOCS_PAGE_LOCALES_URL).flush('x', { status: 500, statusText: 'x' });
    await failingDone;

    expect(failing.hasManifest()).toBe(false);
    expect(failing.pageExists('/docs/anything')).toBe(true);
  });

  it('does not request the manifest during server rendering', async () => {
    const service = createService({ platform: 'server' });

    await service.init();

    TestBed.inject(HttpTestingController).expectNone(DOCS_PAGE_LOCALES_URL);
    expect(service.hasManifest()).toBe(false);
  });
});
