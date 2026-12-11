import { InjectionToken } from '@angular/core';

/** Title and summary of one documentation page, keyed by its navigation path (`/docs/...`). */
export interface DocsPageSummary {
  title: string;
  summary: string;
}

export type DocsSsrPageIndex = ReadonlyMap<string, DocsPageSummary>;

/**
 * Page titles and summaries for server rendering, read by the docs server from the generated search index
 * (`assets/docs/index.json`). Lets SSR emit title, description and canonical without loading page content.
 * Absent in the browser.
 */
export const DOCS_SSR_PAGE_INDEX = new InjectionToken<DocsSsrPageIndex>('DOCS_SSR_PAGE_INDEX');

/**
 * Builds the SSR page index from the parsed `index.json` (`{ entries: [{ path, title, summary }] }`).
 * Malformed entries are skipped; anything that is not an index yields an empty map.
 */
export function createDocsSsrPageIndex(raw: unknown): DocsSsrPageIndex {
  const index = new Map<string, DocsPageSummary>();
  const entries = (raw as { entries?: unknown } | null)?.entries;

  if (!Array.isArray(entries)) {
    return index;
  }

  for (const entry of entries) {
    const { path, title, summary } = (entry ?? {}) as Record<string, unknown>;

    if (typeof path !== 'string' || !path.startsWith('/docs') || typeof title !== 'string') {
      continue;
    }

    index.set(path.replace(/\/+$/, '') || '/docs', {
      title,
      summary: typeof summary === 'string' ? summary : '',
    });
  }

  return index;
}
