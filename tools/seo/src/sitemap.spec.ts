import { buildSitemapXml, collectDocsPaths, collectPrerenderedPaths, readProjectLocales } from './sitemap';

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

describe('collectDocsPaths', () => {
  it('lists the docs pages of the search index', () => {
    const index = { entries: [{ path: '/docs' }, { path: '/docs/ai-agents/' }, { path: '/search' }, { title: 'x' }] };

    expect(collectDocsPaths(index, ['en', 'de'])).toEqual(['/docs', '/docs/ai-agents']);
  });
});

describe('buildSitemapXml', () => {
  it('lists every page per locale with hreflang alternates and x-default', () => {
    const xml = buildSitemapXml('https://agenstra.com', ['/', '/pricing'], ['en', 'de']);

    expect(xml).toContain('<loc>https://agenstra.com/en</loc>');
    expect(xml).toContain('<loc>https://agenstra.com/de/pricing</loc>');
    expect(xml).toContain('<xhtml:link rel="alternate" hreflang="de" href="https://agenstra.com/de/pricing"/>');
    expect(xml).toContain('<xhtml:link rel="alternate" hreflang="x-default" href="https://agenstra.com/"/>');
    expect(xml.match(/<url>/g)).toHaveLength(4);
  });

  it('escapes XML special characters', () => {
    const xml = buildSitemapXml('https://agenstra.com', ['/a&b'], ['en']);

    expect(xml).toContain('<loc>https://agenstra.com/en/a&amp;b</loc>');
  });

  it('rejects an invalid origin', () => {
    expect(() => buildSitemapXml('javascript:alert(1)', ['/'], ['en'])).toThrow('Invalid sitemap origin');
  });
});
