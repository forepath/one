import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createDocsRenderProviders, loadDocsSsrPageIndex } from './docs-render-providers';

// ESM-only Angular packages: only the token and the pure index builder are needed here.
jest.mock('@forepath/shared/frontend/util-docs-parser', () => ({
  DOCS_SSR_PAGE_INDEX: 'DOCS_SSR_PAGE_INDEX',
  createDocsSsrPageIndex: (raw: { entries?: { path: string; title: string }[] }) =>
    new Map((raw.entries ?? []).map((entry) => [entry.path, { title: entry.title, summary: '' }])),
}));

describe('loadDocsSsrPageIndex', () => {
  let browserDist: string;
  const logger = { warn: jest.fn() };

  beforeEach(() => {
    browserDist = mkdtempSync(join(tmpdir(), 'docs-index-'));
    logger.warn.mockClear();
  });

  afterEach(() => rmSync(browserDist, { recursive: true, force: true }));

  function writeIndex(content: string): void {
    mkdirSync(join(browserDist, 'assets', 'docs'), { recursive: true });
    writeFileSync(join(browserDist, 'assets', 'docs', 'index.json'), content);
  }

  it('reads the generated search index of the locale build', () => {
    writeIndex(JSON.stringify({ entries: [{ path: '/docs', title: 'Documentation' }] }));

    expect(loadDocsSsrPageIndex(browserDist, logger).get('/docs')).toEqual({ title: 'Documentation', summary: '' });
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('returns an empty index and warns when the file is missing', () => {
    expect(loadDocsSsrPageIndex(browserDist, logger).size).toBe(0);
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('Docs index not found'));
  });

  it('returns an empty index and warns when the file is broken', () => {
    writeIndex('{ not json');

    expect(loadDocsSsrPageIndex(browserDist, logger).size).toBe(0);
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('Failed to read docs index'), expect.any(String));
  });

  it('provides the index under the SSR token', () => {
    writeIndex(JSON.stringify({ entries: [{ path: '/docs/x', title: 'X' }] }));

    const [provider] = createDocsRenderProviders(browserDist) as { provide: unknown; useValue: Map<string, unknown> }[];

    expect(provider.provide).toBe('DOCS_SSR_PAGE_INDEX');
    expect(provider.useValue.has('/docs/x')).toBe(true);
  });
});
