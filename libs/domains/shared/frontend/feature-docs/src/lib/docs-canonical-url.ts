import type { EnvironmentProviders } from '@angular/core';
import type { EnvironmentWithDocs } from '@forepath/shared/frontend/util-configuration';
import { provideCanonicalUrl } from '@forepath/shared/frontend/util-meta';

import { normalizeDocsRoutePath } from './utils/docs-route-path';

/** Public origin of a docs site (`https://docs.agenstra.com`). */
export function getDocsSiteOrigin(contentRoot: string): string {
  return `https://docs.${contentRoot}.com`;
}

/**
 * Canonical path of a docs router path: the search page keeps its own URL; every other path maps to its navigation
 * path (`/agenstra/x`, `/docs/x/README` → `/docs/x`), so legacy aliases share one canonical.
 */
export function resolveDocsCanonicalPath(routerPath: string, contentRoot: string): string {
  const path = routerPath.split(/[?#]/)[0] ?? '/';

  if (path === '/search' || path.startsWith('/search/')) {
    return '/search';
  }

  return normalizeDocsRoutePath(path, contentRoot);
}

/**
 * Canonical URL, hreflang alternates and `og:url` for a docs app (see `provideCanonicalUrl`).
 */
export function provideDocsCanonicalUrl(environment: EnvironmentWithDocs): EnvironmentProviders {
  const contentRoot = environment.docs.contentRoot;

  return provideCanonicalUrl(() => ({
    origin: getDocsSiteOrigin(contentRoot),
    localized: environment.application.production,
    resolvePath: (routerPath) => resolveDocsCanonicalPath(routerPath, contentRoot),
  }));
}
