/**
 * Maps a docs router URL to its navigation path (`/docs/...`): drops query and fragment, converts the legacy
 * `/{contentRoot}/...`, `/agenstra/...` and `/framework/...` prefixes, strips a trailing `README` and falls back to
 * `/docs` for anything else. The docs page, the canonical URL (`provideDocsCanonicalUrl`) and the SSR page metadata
 * all key on this path.
 */
export function normalizeDocsRoutePath(url: string, contentRoot: string): string {
  const path = (url || '/').split('?')[0].split('#')[0];
  let normalizedPath = path;

  for (const root of [contentRoot, 'agenstra', 'framework']) {
    if (normalizedPath.startsWith(`/${root}/`)) {
      normalizedPath = normalizedPath.replace(`/${root}/`, '/docs/');
      break;
    }

    if (normalizedPath === `/${root}`) {
      normalizedPath = '/docs';
      break;
    }
  }

  if (!normalizedPath.startsWith('/docs')) {
    normalizedPath = '/docs';
  }

  normalizedPath = normalizedPath.replace(/\/README$/g, '').replace(/README$/g, '');

  return normalizedPath.replace(/\/+$/, '') || '/docs';
}
