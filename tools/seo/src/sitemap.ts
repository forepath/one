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

/** A docs page of the sitemap: canonical path and the locales it has content in. */
export interface DocsSitemapPage {
  path: string;
  locales: string[];
}

/**
 * Pages of a docs site from its generated page locale manifest (`assets/docs/pages.json`:
 * `{ pages: { "/docs/...": ["en", "de"] } }`), sorted. Locales outside the build are dropped; pages without any
 * build locale are skipped. The search page is `noindex` and not part of the manifest.
 */
export function collectDocsPages(manifest: unknown, locales: readonly string[]): DocsSitemapPage[] {
  const pages = (manifest as { pages?: unknown } | null)?.pages;

  if (!pages || typeof pages !== 'object' || Array.isArray(pages)) {
    return [];
  }

  const byPath = new Map<string, Set<string>>();

  for (const [rawPath, pageLocales] of Object.entries(pages as Record<string, unknown>)) {
    if (!rawPath.startsWith('/docs') || !Array.isArray(pageLocales)) {
      continue;
    }

    const path = normalizeCanonicalPath(rawPath, locales);
    const known = pageLocales.filter(
      (locale): locale is string => typeof locale === 'string' && locales.includes(locale),
    );
    const entry = byPath.get(path) ?? new Set<string>();

    known.forEach((locale) => entry.add(locale));
    byPath.set(path, entry);
  }

  return sortPaths([...byPath.keys()])
    .map((path) => ({ path, locales: locales.filter((locale) => byPath.get(path)?.has(locale)) }))
    .filter((page) => page.locales.length > 0);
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
 * its locales and `x-default` (the same URLs `CanonicalUrlService` puts into the page head). `localesOf` limits a
 * page to the locales it has content in (docs pages without a translation); default: every locale.
 */
export function buildSitemapXml(
  origin: string,
  paths: readonly string[],
  locales: readonly string[],
  localesOf: (path: string) => readonly string[] = () => locales,
): string {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
  ];

  for (const path of paths) {
    const pageLocales = locales.filter((locale) => localesOf(path).includes(locale));
    const alternates = buildHreflangAlternates(origin, path, pageLocales);
    const urlLocales: (string | null)[] = locales.length ? pageLocales : [null];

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
