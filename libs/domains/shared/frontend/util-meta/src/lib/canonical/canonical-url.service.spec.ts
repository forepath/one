import { DOCUMENT } from '@angular/common';
import { Component, LOCALE_ID, PLATFORM_ID, type Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, type Routes } from '@angular/router';
import { SUPPORTED_LOCALES } from '@forepath/shared/frontend/util-configuration';

import {
  type CanonicalUrlConfig,
  CanonicalUrlService,
  CONSOLE_DEFAULT_ROBOTS,
  INDEXABLE_ROUTE_DATA,
  provideCanonicalUrl,
  provideConsoleCanonicalUrl,
} from './canonical-url.service';

@Component({ template: '', standalone: true })
class PageComponent {}

const routes: Routes = [
  { path: '', component: PageComponent },
  { path: 'pricing', component: PageComponent },
  { path: 'login', component: PageComponent, data: INDEXABLE_ROUTE_DATA },
  { path: 'callback', component: PageComponent, data: { canonical: false } },
  { path: 'billing', redirectTo: '' },
  {
    path: 'parent',
    data: { robots: 'index, follow' },
    children: [
      { path: 'child', component: PageComponent },
      { path: 'hidden', component: PageComponent, data: { robots: 'noindex, follow' } },
    ],
  },
  { path: '**', redirectTo: '' },
];

function setup(options: {
  config?: CanonicalUrlConfig;
  consoleLocalized?: boolean;
  locale?: string;
  locales?: string[];
  platform?: 'browser' | 'server';
}): { router: Router; document: Document } {
  const providers: Provider[] = [
    { provide: LOCALE_ID, useValue: options.locale ?? 'de' },
    { provide: SUPPORTED_LOCALES, useValue: options.locales ?? ['en', 'de'] },
    { provide: PLATFORM_ID, useValue: options.platform ?? 'browser' },
  ];

  TestBed.configureTestingModule({
    providers: [
      provideRouter(routes),
      ...providers,
      options.config
        ? provideCanonicalUrl(() => options.config as CanonicalUrlConfig)
        : provideConsoleCanonicalUrl(options.consoleLocalized ?? true),
    ],
  });

  return { router: TestBed.inject(Router), document: TestBed.inject(DOCUMENT) };
}

function head(document: Document) {
  return {
    canonical: () =>
      Array.from(document.head.querySelectorAll('link[rel="canonical"]')).map((l) => l.getAttribute('href')),
    alternates: () =>
      Array.from(document.head.querySelectorAll('link[rel="alternate"][hreflang]')).map(
        (l) => `${l.getAttribute('hreflang')}=${l.getAttribute('href')}`,
      ),
    ogUrl: () => document.head.querySelector('meta[property="og:url"]')?.getAttribute('content') ?? null,
    robots: () => document.head.querySelector('meta[name="robots"]')?.getAttribute('content') ?? null,
  };
}

beforeEach(() => {
  // jsdom shares one document between tests.
  document.head
    .querySelectorAll('link[rel="canonical"], link[rel="alternate"], meta[property="og:url"], meta[name="robots"]')
    .forEach((element) => element.remove());
});

describe('CanonicalUrlService (fixed origin, landing / docs)', () => {
  const config: CanonicalUrlConfig = { origin: 'https://agenstra.com', localized: true };

  it('sets one canonical link, og:url and hreflang alternates for the localized URL', async () => {
    const { router, document } = setup({ config });
    const tags = head(document);

    await router.navigateByUrl('/pricing?utm_source=x#plans');

    expect(tags.canonical()).toEqual(['https://agenstra.com/de/pricing']);
    expect(tags.ogUrl()).toBe('https://agenstra.com/de/pricing');
    expect(tags.alternates()).toEqual([
      'en=https://agenstra.com/en/pricing',
      'de=https://agenstra.com/de/pricing',
      'x-default=https://agenstra.com/en/pricing',
    ]);
    expect(document.head.querySelector('meta[name="canonical"]')).toBeNull();
  });

  it('updates the same element on every navigation instead of adding new ones', async () => {
    const { router, document } = setup({ config });
    const tags = head(document);

    await router.navigateByUrl('/pricing');
    await router.navigateByUrl('/');
    await router.navigateByUrl('/pricing?ref=nav');

    expect(tags.canonical()).toEqual(['https://agenstra.com/de/pricing']);
    expect(tags.alternates()).toHaveLength(3);
  });

  it('adopts a prerendered canonical and removes duplicates', async () => {
    const { router, document } = setup({ config });

    for (let i = 0; i < 2; i++) {
      const link = document.createElement('link');

      link.setAttribute('rel', 'canonical');
      link.setAttribute('href', 'https://agenstra.com/de/old');
      document.head.appendChild(link);
    }

    await router.navigateByUrl('/pricing');

    expect(head(document).canonical()).toEqual(['https://agenstra.com/de/pricing']);
  });

  it('canonicalizes redirect and catch-all routes to their target', async () => {
    const { router, document } = setup({ config });

    await router.navigateByUrl('/billing');
    expect(head(document).canonical()).toEqual(['https://agenstra.com/de/']);

    await router.navigateByUrl('/does/not/exist');
    expect(head(document).canonical()).toEqual(['https://agenstra.com/de/']);
  });

  it('drops all identity tags for routes with canonical: false', async () => {
    const { router, document } = setup({ config });
    const tags = head(document);

    await router.navigateByUrl('/pricing');
    await router.navigateByUrl('/callback?code=abc&state=xyz');

    expect(tags.canonical()).toEqual([]);
    expect(tags.alternates()).toEqual([]);
    expect(tags.ogUrl()).toBeNull();
  });

  it('does not touch robots without a default or route data', async () => {
    const { router, document } = setup({ config });

    await router.navigateByUrl('/pricing');

    expect(head(document).robots()).toBeNull();
  });

  it('omits the locale prefix and alternates in non-localized builds', async () => {
    const { router, document } = setup({ config: { origin: 'https://agenstra.com', localized: false } });

    await router.navigateByUrl('/pricing');

    expect(head(document).canonical()).toEqual(['https://agenstra.com/pricing']);
    expect(head(document).alternates()).toEqual([]);
  });

  it('emits during server rendering', async () => {
    const { router, document } = setup({ config, platform: 'server' });

    await router.navigateByUrl('/pricing');

    expect(head(document).canonical()).toEqual(['https://agenstra.com/de/pricing']);
  });

  it('applies a custom path resolver and lets it drop the canonical', async () => {
    const { router, document } = setup({
      config: {
        ...config,
        resolvePath: (path) => (path === '/pricing' ? '/plans' : null),
      },
    });

    await router.navigateByUrl('/pricing');
    expect(head(document).canonical()).toEqual(['https://agenstra.com/de/plans']);

    await router.navigateByUrl('/');
    expect(head(document).canonical()).toEqual([]);
  });

  it('lists alternates only for the locales the page exists in', async () => {
    const { router, document } = setup({
      config: {
        ...config,
        resolveAlternateLocales: (path) => (path === '/pricing' ? ['de', 'fr'] : path === '/' ? ['en', 'de'] : null),
      },
    });

    await router.navigateByUrl('/pricing');
    // Fewer than two build locales: no alternates, the canonical stays.
    expect(head(document).alternates()).toEqual([]);
    expect(head(document).canonical()).toEqual(['https://agenstra.com/de/pricing']);

    await router.navigateByUrl('/');
    expect(head(document).alternates()).toEqual([
      'en=https://agenstra.com/en/',
      'de=https://agenstra.com/de/',
      'x-default=https://agenstra.com/en/',
    ]);
  });

  it('suppress() removes the tags until the next navigation', async () => {
    const { router, document } = setup({ config });

    await router.navigateByUrl('/pricing');
    TestBed.inject(CanonicalUrlService).suppress();
    expect(head(document).canonical()).toEqual([]);
    expect(head(document).ogUrl()).toBeNull();

    await router.navigateByUrl('/');
    expect(head(document).canonical()).toEqual(['https://agenstra.com/de/']);
  });

  it('takes the locale from the build base href over LOCALE_ID (one SSR process serves every locale)', async () => {
    const base = document.createElement('base');

    base.setAttribute('href', '/en/');
    document.head.appendChild(base);

    try {
      const { router, document: doc } = setup({ config, locale: 'de' });

      await router.navigateByUrl('/pricing');

      expect(head(doc).canonical()).toEqual(['https://agenstra.com/en/pricing']);
    } finally {
      base.remove();
    }
  });

  it('ignores a base href that is not a build locale', async () => {
    const base = document.createElement('base');

    base.setAttribute('href', '/');
    document.head.appendChild(base);

    try {
      const { router, document: doc } = setup({ config, locale: 'de' });

      await router.navigateByUrl('/pricing');

      expect(head(doc).canonical()).toEqual(['https://agenstra.com/de/pricing']);
    } finally {
      base.remove();
    }
  });

  it('falls back to the active locale when the build declares none', async () => {
    const { router, document } = setup({ config, locales: [] });

    await router.navigateByUrl('/pricing');

    expect(head(document).canonical()).toEqual(['https://agenstra.com/de/pricing']);
    expect(head(document).alternates()).toEqual([]);
  });
});

describe('CanonicalUrlService (console preset)', () => {
  it('uses the browser origin and noindex by default, without alternates', async () => {
    const { router, document } = setup({});
    const tags = head(document);
    const origin = document.location.origin;

    await router.navigateByUrl('/pricing');

    expect(tags.canonical()).toEqual([`${origin}/de/pricing`]);
    expect(tags.robots()).toBe(CONSOLE_DEFAULT_ROBOTS);
    expect(tags.alternates()).toEqual([]);
  });

  it('makes indexable routes indexable, with alternates, and never puts tokens in the canonical', async () => {
    const { router, document } = setup({});
    const tags = head(document);
    const origin = document.location.origin;

    await router.navigateByUrl('/login?token=secret');

    expect(tags.canonical()).toEqual([`${origin}/de/login`]);
    expect(tags.robots()).toBe('index, follow');
    expect(tags.alternates()).toContain(`en=${origin}/en/login`);

    await router.navigateByUrl('/pricing');

    expect(tags.robots()).toBe(CONSOLE_DEFAULT_ROBOTS);
    expect(tags.alternates()).toEqual([]);
  });

  it('inherits robots from parent routes, deeper routes winning', async () => {
    const { router, document } = setup({});

    await router.navigateByUrl('/parent/child');
    expect(head(document).robots()).toBe('index, follow');

    await router.navigateByUrl('/parent/hidden');
    expect(head(document).robots()).toBe('noindex, follow');
  });

  it('emits nothing during server rendering (the origin would come from the Host header)', async () => {
    const { router, document } = setup({ platform: 'server' });

    await router.navigateByUrl('/login');

    expect(head(document).canonical()).toEqual([]);
    expect(head(document).robots()).toBe('index, follow');
  });
});
