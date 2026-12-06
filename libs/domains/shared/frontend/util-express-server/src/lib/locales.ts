import { existsSync, readdirSync, statSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { join } from 'node:path';

export interface DiscoverLocalesOptions {
  /** Returned (alone) when the directory is missing or holds no locale folder. */
  defaultLocale: string;
  /**
   * Accepts a candidate folder (absolute path) as a locale. Default: every directory.
   * The delegating server only counts folders that hold a locale `server.mjs`.
   */
  isLocaleDirectory?: (absolutePath: string) => boolean;
  logger?: Pick<Console, 'log' | 'warn' | 'error'>;
}

/**
 * Lists the locales a localized build actually contains: the names of the locale folders in `root`
 * (`browser/en`, `browser/de`, … for the consoles; `server/en`, `server/de`, … for docs and landings).
 * Falls back to `[defaultLocale]` when nothing is found, so a server still boots.
 */
export function discoverLocalesFromDirectory(root: string, options: DiscoverLocalesOptions): string[] {
  const { defaultLocale, isLocaleDirectory, logger = console } = options;

  if (!existsSync(root)) {
    logger.warn(`Build directory not found: ${root}`);

    return [defaultLocale];
  }

  try {
    const locales = readdirSync(root)
      .filter((entry) => {
        const entryPath = join(root, entry);

        return statSync(entryPath).isDirectory() && (isLocaleDirectory?.(entryPath) ?? true);
      })
      .sort();

    if (locales.length === 0) {
      logger.warn(`No locale directories found in ${root}, using default locale`);

      return [defaultLocale];
    }

    logger.log(`Found ${locales.length} locale(s): ${locales.join(', ')}`);

    return locales;
  } catch (error: unknown) {
    logger.error(`Error reading locales from ${root}:`, error);

    return [defaultLocale];
  }
}

/**
 * Picks the locale for a request: the URL prefix (`/en/...`, `/de/...`) first, since the language
 * switchers navigate to it explicitly; then the visitor's preferred Accept-Language match; then `defaultLocale`.
 */
export function resolveLocaleFromRequest(
  req: Pick<IncomingMessage, 'url' | 'headers'>,
  availableLocales: readonly string[],
  defaultLocale: string,
): string {
  // The Host header is irrelevant for the path; a fixed base keeps malformed hosts from throwing.
  const url = new URL(req.url || '/', 'http://localhost');
  const pathSegments = url.pathname.split('/').filter(Boolean);

  if (pathSegments.length > 0 && availableLocales.includes(pathSegments[0])) {
    return pathSegments[0];
  }

  return matchAcceptLanguage(req.headers['accept-language'], availableLocales) ?? defaultLocale;
}

/**
 * The visitor's most preferred available locale from an Accept-Language header, or `null`.
 * Honours q-values and header order (not the order of `availableLocales`, which comes from the build folders),
 * matches the language part of a tag (`de-DE` → `de`) and skips `q=0` entries.
 */
export function matchAcceptLanguage(
  header: string | string[] | undefined,
  availableLocales: readonly string[],
): string | null {
  const value = Array.isArray(header) ? header.join(',') : header;

  if (!value) {
    return null;
  }

  const byLanguage = new Map(availableLocales.map((locale) => [locale.toLowerCase(), locale]));
  const ranges = value
    .split(',')
    .map((part, index) => {
      const [tag = '', ...params] = part.trim().split(';');
      const qParam = params.map((param) => param.trim()).find((param) => param.toLowerCase().startsWith('q='));
      const q = qParam === undefined ? 1 : Number.parseFloat(qParam.slice(2));

      return { tag: tag.trim().toLowerCase(), q: Number.isFinite(q) ? q : 0, index };
    })
    .filter((range) => range.tag && range.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index);

  for (const { tag } of ranges) {
    const match = byLanguage.get(tag) ?? byLanguage.get(tag.split('-')[0] ?? '');

    if (match) {
      return match;
    }
  }

  return null;
}
