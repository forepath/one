import { InjectionToken } from '@angular/core';

import type { DocsPageLocalesManifest } from './docs-markdown';

/**
 * The generated page locale manifest (`assets/docs/pages.json`) for server rendering, read once by the docs server.
 * In the browser the docs app loads the same file before the first navigation. Absent when the build has none.
 */
export const DOCS_PAGE_LOCALES = new InjectionToken<DocsPageLocalesManifest | null>('DOCS_PAGE_LOCALES');
