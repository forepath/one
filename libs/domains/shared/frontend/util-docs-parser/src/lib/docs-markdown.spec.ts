import {
  docsRoutePathForFile,
  extractHeadings,
  extractNavLabel,
  extractSummary,
  extractTitle,
  parseDocsPageLocalesManifest,
  resolveDocsFallbackLocale,
  resolveDocsRelativePath,
  slugifyHeading,
  stripHtmlComments,
} from './docs-markdown';

describe('slugifyHeading', () => {
  it('keeps the ids of English headings (spaces to hyphens, punctuation dropped, runs collapsed)', () => {
    expect(slugifyHeading('Controller → agent-manager over mTLS')).toBe('controller-agent-manager-over-mtls');
    expect(slugifyHeading('AR-001 (Desktop app: no OS-trusted code signing / no in-app auto-update)')).toBe(
      'ar-001-desktop-app-no-os-trusted-code-signing-no-in-app-auto-update',
    );
    expect(slugifyHeading('snake_case `code` and v1.2')).toBe('snake_case-code-and-v12');
  });

  it('keeps umlauts and sharp s of German headings', () => {
    expect(slugifyHeading('Übersicht')).toBe('übersicht');
    expect(slugifyHeading('Größen & Maße')).toBe('größen-maße');
  });
});

describe('extractHeadings', () => {
  it('ignores lines in code fences and the nav comment', () => {
    const content = [
      '<!-- nav: Mahnwesen -->',
      '',
      '# Mahnwesen',
      '',
      '```bash',
      '# not a heading',
      '```',
      '',
      '~~~',
      '## also not',
      '~~~',
      '## [Stufen](./x.md) ##',
    ].join('\n');

    expect(extractHeadings(content)).toEqual([
      { level: 1, text: 'Mahnwesen', id: 'mahnwesen' },
      { level: 2, text: 'Stufen', id: 'stufen' },
    ]);
  });
});

describe('extractNavLabel / stripHtmlComments', () => {
  it('reads the sidebar label comment', () => {
    expect(extractNavLabel('<!-- nav: Erste Schritte -->\n\n# Getting started')).toBe('Erste Schritte');
    expect(extractNavLabel('# Without label')).toBeNull();
    expect(extractNavLabel('<!-- nav:   -->')).toBeNull();
  });

  it('removes comments from the content', () => {
    expect(stripHtmlComments('<!-- nav: X -->\n\n# Title')).toBe('\n\n# Title');
    expect(stripHtmlComments('a<!<!---->-- b -->c')).toBe('ac');
  });
});

describe('extractTitle / extractSummary', () => {
  it('uses the H1 and the first paragraph, never the nav comment', () => {
    const content =
      '<!-- nav: Dunning and collection reminders -->\n\n# Dunning\n\nDecabill reminds customers of overdue invoices.';

    expect(extractTitle(content, 'features/dunning.md')).toBe('Dunning');
    expect(extractSummary(content)).toBe('Decabill reminds customers of overdue invoices.');
  });

  it('falls back to the file name without an H1', () => {
    expect(extractTitle('text only', 'features/cart-and-checkout.md')).toBe('Cart And Checkout');
  });
});

describe('docsRoutePathForFile / resolveDocsRelativePath', () => {
  it('maps files to navigation paths', () => {
    expect(docsRoutePathForFile('README.md')).toBe('/docs');
    expect(docsRoutePathForFile('features/README.md')).toBe('/docs/features');
    expect(docsRoutePathForFile('features/dunning.md')).toBe('/docs/features/dunning');
  });

  it('resolves relative targets inside the locale folder only', () => {
    expect(resolveDocsRelativePath('features', '../security/x.md')).toBe('security/x.md');
    expect(resolveDocsRelativePath('features', './y.md')).toBe('features/y.md');
    expect(resolveDocsRelativePath('', 'features/z.md')).toBe('features/z.md');
    expect(resolveDocsRelativePath('features', '../../../apps/x/README.md')).toBeNull();
  });
});

describe('parseDocsPageLocalesManifest / resolveDocsFallbackLocale', () => {
  const manifest = parseDocsPageLocalesManifest({
    sourceLocale: 'en',
    locales: ['en', 'de'],
    pages: { '/docs': ['en', 'de'], '/docs/x': ['en'], '/evil': ['en'], '/docs/bad': 'en' },
  });

  it('keeps only docs pages with locale lists', () => {
    expect(manifest?.pages).toEqual({ '/docs': ['en', 'de'], '/docs/x': ['en'] });
    expect(parseDocsPageLocalesManifest({ locales: [] })).toBeNull();
    expect(parseDocsPageLocalesManifest(null)).toBeNull();
  });

  it('falls back to the source locale for untranslated pages only', () => {
    expect(resolveDocsFallbackLocale(manifest, '/docs/x', 'de')).toBe('en');
    expect(resolveDocsFallbackLocale(manifest, '/docs', 'de')).toBeNull();
    expect(resolveDocsFallbackLocale(manifest, '/docs/x', 'en')).toBeNull();
    expect(resolveDocsFallbackLocale(manifest, '/docs/missing', 'de')).toBeNull();
    expect(resolveDocsFallbackLocale(manifest, '/docs/x', 'fr')).toBeNull();
    expect(resolveDocsFallbackLocale(null, '/docs/x', 'de')).toBeNull();
  });
});
