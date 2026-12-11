import {
  buildCanonicalUrl,
  buildHreflangAlternates,
  normalizeCanonicalPath,
} from '@forepath/shared/frontend/util-meta/canonical';

/** The `i18n` block of an Angular app's `project.json`. */
export interface ProjectI18nConfig {
  sourceLocale?: string | { code?: string };
  locales?: Record<string, unknown>;
}

/**
 * Locales of a localized build: the source locale first, then the translation locales, the same set the Angular
 * build emits as `browser/<locale>` folders and the servers discover from them.
 */
export function readProjectLocales(i18n: ProjectI18nConfig | undefined): string[] {
  if (!i18n) {
    return [];
  }

  const source = typeof i18n.sourceLocale === 'string' ? i18n.sourceLocale : i18n.sourceLocale?.code;
  const locales = [source, ...Object.keys(i18n.locales ?? {})]
    .filter((locale): locale is string => typeof locale === 'string' && locale.length > 0)
    .map((locale) => locale.toLowerCase());

  return [...new Set(locales)];
}

/**
 * Canonical (locale-free) paths of a landing page from the build's `prerendered-routes.json`
 * (`{ routes: { "/en/pricing": {} } }`), sorted, home first.
 */
export function collectPrerenderedPaths(prerenderedRoutes: unknown, locales: readonly string[]): string[] {
  const routes = (prerenderedRoutes as { routes?: unknown } | null)?.routes;

  if (!routes || typeof routes !== 'object') {
    return [];
  }

  const paths = new Set(Object.keys(routes).map((route) => normalizeCanonicalPath(route, locales)));

  return sortPaths([...paths]);
}

/**
 * Canonical paths of a docs site from its generated search index (`{ entries: [{ path: "/docs/..." }] }`).
 * The search page is `noindex` and not part of the index.
 */
export function collectDocsPaths(docsIndex: unknown, locales: readonly string[]): string[] {
  const entries = (docsIndex as { entries?: unknown } | null)?.entries;

  if (!Array.isArray(entries)) {
    return [];
  }

  const paths = new Set<string>();

  for (const entry of entries) {
    const path = (entry as { path?: unknown } | null)?.path;

    if (typeof path === 'string' && path.startsWith('/docs')) {
      paths.add(normalizeCanonicalPath(path, locales));
    }
  }

  return sortPaths([...paths]);
}

function sortPaths(paths: string[]): string[] {
  return paths.sort((a, b) => (a === '/' ? -1 : b === '/' ? 1 : a.localeCompare(b)));
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * `sitemap.xml` listing every page once per locale under its canonical URL, each with the hreflang alternates of
 * all locales and `x-default` (the same URLs `CanonicalUrlService` puts into the page head).
 */
export function buildSitemapXml(origin: string, paths: readonly string[], locales: readonly string[]): string {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
  ];
  const urlLocales: (string | null)[] = locales.length ? [...locales] : [null];

  for (const path of paths) {
    const alternates = buildHreflangAlternates(origin, path, locales);

    for (const locale of urlLocales) {
      const loc = buildCanonicalUrl({ origin, path, locale, supportedLocales: locales });

      if (!loc) {
        throw new Error(`Invalid sitemap origin: ${origin}`);
      }

      lines.push('  <url>', `    <loc>${escapeXml(loc)}</loc>`);

      for (const alternate of alternates) {
        lines.push(
          `    <xhtml:link rel="alternate" hreflang="${escapeXml(alternate.hreflang)}" href="${escapeXml(alternate.href)}"/>`,
        );
      }

      lines.push('  </url>');
    }
  }

  lines.push('</urlset>', '');

  return lines.join('\n');
}
