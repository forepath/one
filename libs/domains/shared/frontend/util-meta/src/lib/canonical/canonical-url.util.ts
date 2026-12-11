/**
 * Pure URL rules behind `<link rel="canonical">`, the hreflang alternates, `og:url` and the sitemaps
 * (`tools/seo`), so the markup and the sitemap can never disagree.
 */

export interface CanonicalUrlInput {
  /** `https://agenstra.com` (scheme + host, no path). */
  origin: string;
  /** Router path of the page (may still carry query, fragment, a locale prefix or a trailing slash). */
  path: string;
  /** Locale prefix to put in front of the path; `null` for non-localized URLs (development builds, x-default). */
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
 * Absolute canonical URL: origin + optional `/{locale}` + normalized path, never a query or fragment.
 * Returns `null` when the origin is not an absolute http(s) origin.
 */
export function buildCanonicalUrl(input: CanonicalUrlInput): string | null {
  const origin = normalizeCanonicalOrigin(input.origin);

  if (!origin) {
    return null;
  }

  const path = normalizeCanonicalPath(input.path, input.supportedLocales);
  const localizedPath = input.locale ? (path === '/' ? `/${input.locale}` : `/${input.locale}${path}`) : path;
  // The pathname setter keeps the origin's host even for paths that look protocol-relative.
  const url = new URL(origin);

  url.pathname = localizedPath;

  return url.href;
}

/**
 * hreflang alternates for a page: one per locale plus `x-default` (the unprefixed URL, which negotiates the
 * language via Accept-Language). Empty when fewer than two locales are known.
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

  const xDefault = buildCanonicalUrl({ origin, path, locale: null, supportedLocales });

  if (xDefault && alternates.length) {
    alternates.push({ hreflang: 'x-default', href: xDefault });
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
