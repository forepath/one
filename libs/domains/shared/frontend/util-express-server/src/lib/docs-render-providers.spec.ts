import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import express, { type Express } from 'express';

import {
  createDocsFallbackRedirect,
  createDocsRenderProviders,
  loadDocsPageLocales,
  loadDocsSsrPageIndex,
} from './docs-render-providers';

// ESM-only Angular packages: only the tokens and the pure index builder are needed here.
jest.mock('@forepath/shared/frontend/util-docs-parser', () => ({
  DOCS_SSR_PAGE_INDEX: 'DOCS_SSR_PAGE_INDEX',
  DOCS_PAGE_LOCALES: 'DOCS_PAGE_LOCALES',
  createDocsSsrPageIndex: (raw: { entries?: { path: string; title: string }[] }) =>
    new Map((raw.entries ?? []).map((entry) => [entry.path, { title: entry.title, summary: '' }])),
}));

const manifest = {
  sourceLocale: 'en',
  locales: ['en', 'de'],
  pages: { '/docs': ['en', 'de'], '/docs/untranslated': ['en'] },
};

/** One request against an app on an ephemeral port (no redirect following). */
async function call(
  app: Express,
  path: string,
  method = 'GET',
): Promise<{ status: number; location: string | null; setCookie: string | null }> {
  const server = app.listen(0, '127.0.0.1');

  await new Promise<void>((resolve) => server.once('listening', () => resolve()));

  try {
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, {
      method,
      redirect: 'manual',
    });

    return { status: res.status, location: res.headers.get('location'), setCookie: res.headers.get('set-cookie') };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe('docs render providers', () => {
  let root: string;
  const logger = { warn: jest.fn() };

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'docs-index-'));
    logger.warn.mockClear();
  });

  afterEach(() => rmSync(root, { recursive: true, force: true }));

  /** A locale build folder (`browser/<locale>`) with generated docs data for every locale. */
  function writeBuild(locale: string, options: { manifest?: string; index?: Record<string, string> } = {}): string {
    const browserDist = join(root, 'browser', locale);
    const docsDir = join(browserDist, 'assets', 'docs');

    mkdirSync(docsDir, { recursive: true });
    writeFileSync(join(docsDir, 'pages.json'), options.manifest ?? JSON.stringify(manifest));

    for (const [indexLocale, content] of Object.entries(options.index ?? {})) {
      mkdirSync(join(docsDir, indexLocale), { recursive: true });
      writeFileSync(join(docsDir, indexLocale, 'index.json'), content);
    }

    return browserDist;
  }

  describe('loadDocsSsrPageIndex', () => {
    it('reads the search index of the bundle locale', () => {
      const browserDist = writeBuild('de', {
        index: {
          en: JSON.stringify({ entries: [{ path: '/docs', title: 'Documentation' }] }),
          de: JSON.stringify({ entries: [{ path: '/docs', title: 'Dokumentation' }] }),
        },
      });

      expect(loadDocsSsrPageIndex(browserDist, logger).get('/docs')).toEqual({ title: 'Dokumentation', summary: '' });
      expect(logger.warn).not.toHaveBeenCalled();
    });

    it('uses the source locale for a non-localized build folder', () => {
      const browserDist = writeBuild('browser', {
        index: { en: JSON.stringify({ entries: [{ path: '/docs', title: 'Documentation' }] }) },
      });

      expect(loadDocsSsrPageIndex(browserDist, logger).get('/docs')?.title).toBe('Documentation');
    });

    it('returns an empty index and warns when the file is missing or broken', () => {
      expect(loadDocsSsrPageIndex(writeBuild('de'), logger).size).toBe(0);
      expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('Docs index not found'));

      const broken = writeBuild('en', { index: { en: '{ not json' } });

      expect(loadDocsSsrPageIndex(broken, logger).size).toBe(0);
      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining('Failed to read docs index'),
        expect.any(String),
      );
    });
  });

  describe('loadDocsPageLocales', () => {
    it('reads the manifest and tolerates missing or malformed files', () => {
      expect(loadDocsPageLocales(writeBuild('de'), logger)?.pages['/docs/untranslated']).toEqual(['en']);
      expect(loadDocsPageLocales(join(root, 'nothing'), logger)).toBeNull();
      expect(loadDocsPageLocales(writeBuild('en', { manifest: '{"pages": 1}' }), logger)).toBeNull();
      expect(loadDocsPageLocales(writeBuild('fr', { manifest: '{ broken' }), logger)).toBeNull();
    });
  });

  it('provides the index and the manifest under the SSR tokens', () => {
    const browserDist = writeBuild('en', {
      index: { en: JSON.stringify({ entries: [{ path: '/docs/x', title: 'X' }] }) },
    });
    const providers = createDocsRenderProviders(browserDist) as { provide: unknown; useValue: unknown }[];

    expect(
      (providers.find((p) => p.provide === 'DOCS_SSR_PAGE_INDEX')?.useValue as Map<string, unknown>).has('/docs/x'),
    ).toBe(true);
    expect(providers.find((p) => p.provide === 'DOCS_PAGE_LOCALES')?.useValue).toEqual(manifest);
  });

  describe('createDocsFallbackRedirect', () => {
    function appFor(locale: string, manifestJson?: string): Express {
      const app = express();

      app.use(createDocsFallbackRedirect(writeBuild(locale, { manifest: manifestJson })));
      app.use((_req, res) => res.status(200).send('rendered'));

      return app;
    }

    it('redirects untranslated pages to the source-locale URL', async () => {
      const response = await call(appFor('de'), '/docs/untranslated/?x=%0d%0aSet-Cookie:a');

      expect(response.status).toBe(302);
      expect(response.location).toBe('/en/docs/untranslated');
      expect(response.setCookie).toBeNull();
    });

    it('serves translated, unknown and non-page paths in the locale', async () => {
      const app = appFor('de');

      expect((await call(app, '/docs')).status).toBe(200);
      expect((await call(app, '/docs/unknown')).status).toBe(200);
      expect((await call(app, '/docs/agenstra/de/untranslated.md')).status).toBe(200);
      expect((await call(app, '/docs/untranslated', 'POST')).status).toBe(200);
    });

    it('never redirects in the source locale or without a manifest', async () => {
      expect((await call(appFor('en'), '/docs/untranslated')).status).toBe(200);
      expect((await call(appFor('de', '{ broken'), '/docs/untranslated')).status).toBe(200);
    });

    it('does not treat inherited object keys as pages', async () => {
      expect((await call(appFor('de'), '/constructor')).status).toBe(200);
      expect((await call(appFor('de'), '/__proto__')).status).toBe(200);
    });
  });
});
