import { DOCUMENT } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { LOCALE_ID, PLATFORM_ID, RESPONSE_INIT, type ResponseInit, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ENVIRONMENT, SUPPORTED_LOCALES } from '@forepath/shared/frontend/util-configuration';
import {
  DOCS_PAGE_LOCALES,
  DOCS_SSR_PAGE_INDEX,
  type DocsPageLocalesManifest,
} from '@forepath/shared/frontend/util-docs-parser';
import { of } from 'rxjs';

import { provideDocsCanonicalUrl } from '../../docs-canonical-url';
import { DocsContentService, DocsNavigationService } from '../../services';

import { DocsPageComponent } from './docs-page.component';

const environment = {
  application: { production: true, productName: 'Agenstra' },
  socialPreview: { urls: { image: '/assets/images/og-preview.png' } },
  cookieConsent: {
    urls: { terms: 'https://agenstra.com/legal/terms', privacyPolicy: 'https://agenstra.com/legal/privacy' },
  },
  docs: { contentRoot: 'agenstra' },
} as never;

/** Server rendering of a docs page: metadata from the generated index, no content load. */
async function renderOnServer(
  url: string,
  manifest: DocsPageLocalesManifest | null = null,
  responseInit: ResponseInit = {},
): Promise<Document> {
  TestBed.configureTestingModule({
    providers: [
      { provide: RESPONSE_INIT, useValue: responseInit },
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: DOCS_PAGE_LOCALES, useValue: manifest },
      provideRouter([{ path: '**', component: DocsPageComponent }]),
      provideDocsCanonicalUrl(environment),
      { provide: ENVIRONMENT, useValue: environment },
      { provide: PLATFORM_ID, useValue: 'server' },
      { provide: LOCALE_ID, useValue: 'de' },
      { provide: SUPPORTED_LOCALES, useValue: ['en', 'de'] },
      {
        provide: DOCS_SSR_PAGE_INDEX,
        useValue: new Map([['/docs/ai-agents', { title: 'AI Agents', summary: 'Run coding agents.' }]]),
      },
      {
        provide: DocsNavigationService,
        useValue: {
          loadNavigation: () => of([]),
          setActivePath: jest.fn(),
          getBreadcrumbs: () => [],
          activePath: signal('/docs'),
        },
      },
      { provide: DocsContentService, useValue: { loadContent: jest.fn(() => of(null)) } },
    ],
  });

  const harness = await RouterTestingHarness.create();

  await harness.navigateByUrl(url);
  harness.detectChanges();

  return TestBed.inject(DOCUMENT);
}

describe('DocsPageComponent (server rendering)', () => {
  beforeEach(() => {
    document.head
      .querySelectorAll('link[rel="canonical"], link[rel="alternate"], meta[name], meta[property]')
      .forEach((element) => element.remove());
  });

  it('renders title, description, robots and canonical of a known page without loading content', async () => {
    const doc = await renderOnServer('/agenstra/ai-agents?ref=x');

    expect(TestBed.inject(Title).getTitle()).toContain('AI Agents');
    expect(doc.head.querySelector('meta[name="description"]')?.getAttribute('content')).toBe('Run coding agents.');
    expect(doc.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
    expect(doc.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      'https://docs.agenstra.com/de/docs/ai-agents',
    );
    expect(doc.head.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe(
      'https://docs.agenstra.com/de/docs/ai-agents',
    );
    expect(TestBed.inject(DocsContentService).loadContent).not.toHaveBeenCalled();
  });

  it('answers unknown pages with status 404', async () => {
    const responseInit: ResponseInit = {};

    await renderOnServer('/docs/does-not-exist', null, responseInit);

    expect(responseInit.status).toBe(404);
  });

  it.each(['/docs/ai-agents', '/agenstra/ai-agents', '/docs/ai-agents/README', '/docs/ai-agents/'])(
    'answers the known page %p with status 200',
    async (url) => {
      const responseInit: ResponseInit = {};

      await renderOnServer(url, null, responseInit);

      expect(responseInit.status).toBe(200);
    },
  );

  it('marks unknown pages noindex without a canonical', async () => {
    const doc = await renderOnServer('/docs/does-not-exist');

    expect(doc.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, follow');
    expect(doc.head.querySelector('link[rel="canonical"]')).toBeNull();
    expect(doc.head.querySelectorAll('link[rel="alternate"]')).toHaveLength(0);
  });

  it('lists hreflang alternates only for the locales a page has content in', async () => {
    const doc = await renderOnServer('/docs/ai-agents', {
      sourceLocale: 'en',
      locales: ['en', 'de'],
      pages: { '/docs/ai-agents': ['en', 'de'], '/docs/untranslated': ['en'] },
    });
    const hreflangs = Array.from(doc.head.querySelectorAll('link[rel="alternate"]')).map((link) =>
      link.getAttribute('hreflang'),
    );

    expect(hreflangs).toEqual(['en', 'de', 'x-default']);
  });

  it('omits alternates for a page that exists in one locale only', async () => {
    const doc = await renderOnServer('/docs/ai-agents', {
      sourceLocale: 'en',
      locales: ['en', 'de'],
      pages: { '/docs/ai-agents': ['en'] },
    });

    expect(doc.head.querySelectorAll('link[rel="alternate"]')).toHaveLength(0);
    expect(doc.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      'https://docs.agenstra.com/de/docs/ai-agents',
    );
  });
});
