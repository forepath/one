import { buildSitemapXml, collectDocsPages, collectPrerenderedPaths, readProjectLocales } from './sitemap';

describe('readProjectLocales', () => {
  it('lists the source locale first, then the translations', () => {
    expect(readProjectLocales({ sourceLocale: 'en', locales: { de: 'messages.de.xlf' } })).toEqual(['en', 'de']);
  });

  it('accepts the object form of sourceLocale and drops duplicates', () => {
    expect(readProjectLocales({ sourceLocale: { code: 'EN' }, locales: { en: 'x', de: 'y' } })).toEqual(['en', 'de']);
  });

  it('is empty without an i18n block', () => {
    expect(readProjectLocales(undefined)).toEqual([]);
  });
});

describe('collectPrerenderedPaths', () => {
  it('collapses the locale variants into canonical paths, home first', () => {
    const routes = { routes: { '/de': {}, '/de/pricing': {}, '/en': {}, '/en/pricing': {}, '/en/compare/devin': {} } };

    expect(collectPrerenderedPaths(routes, ['en', 'de'])).toEqual(['/', '/compare/devin', '/pricing']);
  });

  it('is empty for a malformed file', () => {
    expect(collectPrerenderedPaths(null, ['en'])).toEqual([]);
    expect(collectPrerenderedPaths({ routes: 'x' }, ['en'])).toEqual([]);
  });
});

describe('collectDocsPages', () => {
  it('lists the docs pages of the page locale manifest with their build locales', () => {
    const manifest = {
      sourceLocale: 'en',
      locales: ['en', 'de'],
      pages: { '/docs/ai-agents/': ['en', 'de', 'fr'], '/docs': ['en', 'de'], '/docs/x': ['en'], '/search': ['en'] },
    };

    expect(collectDocsPages(manifest, ['en', 'de'])).toEqual([
      { path: '/docs', locales: ['en', 'de'] },
      { path: '/docs/ai-agents', locales: ['en', 'de'] },
      { path: '/docs/x', locales: ['en'] },
    ]);
  });

  it('is empty for a malformed manifest and skips pages without a build locale', () => {
    expect(collectDocsPages({ pages: [] }, ['en'])).toEqual([]);
    expect(collectDocsPages(null, ['en'])).toEqual([]);
    expect(collectDocsPages({ pages: { '/docs/y': ['fr'], '/docs/z': 'en' } }, ['en'])).toEqual([]);
  });
});

describe('buildSitemapXml', () => {
  it('lists every page per locale with hreflang alternates and x-default', () => {
    const xml = buildSitemapXml('https://agenstra.com', ['/', '/pricing'], ['en', 'de']);

    expect(xml).toContain('<loc>https://agenstra.com/en/</loc>');
    expect(xml).toContain('<loc>https://agenstra.com/de/pricing</loc>');
    expect(xml).toContain('<xhtml:link rel="alternate" hreflang="de" href="https://agenstra.com/de/pricing"/>');
    expect(xml).toContain('<xhtml:link rel="alternate" hreflang="x-default" href="https://agenstra.com/en/"/>');
    expect(xml.match(/<url>/g)).toHaveLength(4);
  });

  it('lists a page only in its own locales, without alternates when it has one', () => {
    const xml = buildSitemapXml('https://docs.agenstra.com', ['/docs', '/docs/x'], ['en', 'de'], (path) =>
      path === '/docs/x' ? ['en'] : ['en', 'de'],
    );

    expect(xml).toContain('<loc>https://docs.agenstra.com/de/docs</loc>');
    expect(xml).toContain('<loc>https://docs.agenstra.com/en/docs/x</loc>');
    expect(xml).not.toContain('<loc>https://docs.agenstra.com/de/docs/x</loc>');
    expect(xml).not.toContain('href="https://docs.agenstra.com/de/docs/x"');
    expect(xml.match(/<url>/g)).toHaveLength(3);
  });

  it('escapes XML special characters', () => {
    const xml = buildSitemapXml('https://agenstra.com', ['/a&b'], ['en']);

    expect(xml).toContain('<loc>https://agenstra.com/en/a&amp;b</loc>');
  });

  it('rejects an invalid origin', () => {
    expect(() => buildSitemapXml('javascript:alert(1)', ['/'], ['en'])).toThrow('Invalid sitemap origin');
  });
});
