import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { StaticProvider } from '@angular/core';
import {
  createDocsSsrPageIndex,
  DOCS_SSR_PAGE_INDEX,
  type DocsSsrPageIndex,
} from '@forepath/shared/frontend/util-docs-parser';

/** Generated search index of a docs build, relative to the locale's browser dist folder. */
export const DOCS_INDEX_RELATIVE_PATH = join('assets', 'docs', 'index.json');

/**
 * Reads the page titles and summaries for SSR from the build's search index. Never throws: a missing or broken
 * index yields an empty map (pages then render without page-specific metadata, as before).
 */
export function loadDocsSsrPageIndex(
  browserDistFolder: string,
  logger: Pick<Console, 'warn'> = console,
): DocsSsrPageIndex {
  const indexPath = join(browserDistFolder, DOCS_INDEX_RELATIVE_PATH);

  if (!existsSync(indexPath)) {
    logger.warn(`Docs index not found at ${indexPath}; SSR pages render without page metadata`);

    return new Map();
  }

  try {
    return createDocsSsrPageIndex(JSON.parse(readFileSync(indexPath, 'utf8')));
  } catch (error: unknown) {
    logger.warn(`Failed to read docs index ${indexPath}:`, error instanceof Error ? error.message : String(error));

    return new Map();
  }
}

/** SSR providers of a docs app: the page index from the build output. */
export function createDocsRenderProviders(browserDistFolder: string): StaticProvider[] {
  return [{ provide: DOCS_SSR_PAGE_INDEX, useValue: loadDocsSsrPageIndex(browserDistFolder) }];
}
