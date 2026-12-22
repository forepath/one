/**
 * Pure URL rules behind `<link rel="canonical">`, the hreflang alternates, `og:url` and the sitemaps
 * (`tools/seo`), so the markup and the sitemap can never disagree.
 */

export interface CanonicalUrlInput {
  /** `https://agenstra.com` (scheme + host, no path). */
  origin: string;
  /** Router path of the page (may still carry query, fragment, a locale prefix or a trailing slash). */
  path: string;
  /** Locale prefix to put in front of the path; `null` for non-localized URLs (development builds). */
  locale: string | null;
  /** Known locale codes; a leading segment matching one of them is removed from `path` first. */
  supportedLocales: readonly string[];
}

export interface HreflangAlternate {
  hreflang: string;
  href: string;
}

/**
 * The origin of a URL when it is an absolute `http(s)` URL, otherwise `null`.
 */
export function normalizeCanonicalOrigin(origin: string | null | undefined): string | null {
  if (!origin) {
    return null;
  }

  try {
    const url = new URL(origin);

    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      return null;
    }

    return url.origin;
  } catch {
    return null;
  }
}

/**
 * Router path without query, fragment, duplicate or trailing slashes and without a leading locale segment
 * (`/de/pricing/?utm=x#plans` → `/pricing`; `/` stays `/`).
 */
export function normalizeCanonicalPath(path: string, supportedLocales: readonly string[]): string {
  const withoutQuery = (path || '/').split(/[?#]/)[0] ?? '/';
  const segments = withoutQuery.split('/').filter((segment) => segment.length > 0 && segment !== '.');

  if (segments.length > 0 && supportedLocales.includes(segments[0].toLowerCase())) {
    segments.shift();
  }

  return segments.length ? `/${segments.join('/')}` : '/';
}

/**
 * Puts the locale in front of a normalized path. The locale home keeps its trailing slash (`/` + `de` → `/de/`):
 * it is the URL every in-app home link points to (router link `/` under `<base href="/de/">`), so the canonical
 * matches the internal links. Every other path has no trailing slash (`/pricing` + `de` → `/de/pricing`).
 */
export function localizeCanonicalPath(path: string, locale: string): string {
  return path === '/' ? `/${locale}/` : `/${locale}${path}`;
}

/**
 * Absolute canonical URL: origin + optional `/{locale}` + normalized path, never a query or fragment (see
 * {@link localizeCanonicalPath} for the locale home). Returns `null` when the origin is not an absolute http(s) origin.
 */
export function buildCanonicalUrl(input: CanonicalUrlInput): string | null {
  const origin = normalizeCanonicalOrigin(input.origin);

  if (!origin) {
    return null;
  }

  const path = normalizeCanonicalPath(input.path, input.supportedLocales);
  const localizedPath = input.locale ? localizeCanonicalPath(path, input.locale) : path;
  // The pathname setter keeps the origin's host even for paths that look protocol-relative.
  const url = new URL(origin);

  url.pathname = localizedPath;

  return url.href;
}

/**
 * hreflang alternates for a page: one per locale plus `x-default`. Empty when fewer than two locales are known.
 *
 * `x-default` is the canonical URL of the first locale. The locale lists put the source locale first (build define,
 * `project.json` i18n, server folder discovery), so that is the `/en/…` URL. It must be a canonical URL: the
 * unprefixed URL negotiates the language and declares a locale URL as its canonical, which search engines report
 * as hreflang to a non-canonical page.
 */
export function buildHreflangAlternates(
  origin: string,
  path: string,
  supportedLocales: readonly string[],
): HreflangAlternate[] {
  if (supportedLocales.length < 2) {
    return [];
  }

  const alternates: HreflangAlternate[] = [];

  for (const locale of supportedLocales) {
    const href = buildCanonicalUrl({ origin, path, locale, supportedLocales });

    if (href) {
      alternates.push({ hreflang: locale, href });
    }
  }

  const xDefault = alternates[0];

  if (xDefault) {
    alternates.push({ hreflang: 'x-default', href: xDefault.href });
  }

  return alternates;
}

/** `true` when a robots directive allows indexing (no `noindex` / `none`). */
export function isIndexableRobots(robots: string | null | undefined): boolean {
  if (!robots) {
    return true;
  }

  const directives = robots
    .toLowerCase()
    .split(',')
    .map((directive) => directive.trim());

  return !directives.includes('noindex') && !directives.includes('none');
}
