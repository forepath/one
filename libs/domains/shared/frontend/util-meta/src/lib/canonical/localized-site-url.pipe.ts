import { DOCUMENT } from '@angular/common';
import { inject, LOCALE_ID, Pipe, type PipeTransform } from '@angular/core';
import { SUPPORTED_LOCALES } from '@forepath/shared/frontend/util-configuration';

import { resolveActiveLocale } from './active-locale';
import { localizeCanonicalPath, normalizeCanonicalOrigin, normalizeCanonicalPath } from './canonical-url.util';

/**
 * Absolute URL on another localized site (docs, landing) in the given locale: the locale replaces a leading locale
 * segment or is put in front of the path (`https://docs.agenstra.com/docs/x#a` + `de` →
 * `https://docs.agenstra.com/de/docs/x#a`; a site home becomes its canonical `/de/`). Query and fragment are kept. Anything that is not an absolute http(s)
 * URL, or a `null` locale, returns the URL unchanged.
 */
export function localizeSiteUrl(url: string, locale: string | null, supportedLocales: readonly string[]): string {
  if (!locale || !normalizeCanonicalOrigin(url)) {
    return url;
  }

  const parsed = new URL(url);
  const path = normalizeCanonicalPath(parsed.pathname, supportedLocales);

  parsed.pathname = localizeCanonicalPath(path, locale);

  return parsed.href;
}

/**
 * Links a page of another Forepath site in the language of the current page:
 * `[href]="'https://docs.agenstra.com/docs/getting-started' | localizedSiteUrl"` gives `/de/docs/...` on German
 * pages. The locale comes from the locale build's `<base href>` (see {@link resolveActiveLocale}).
 */
@Pipe({ name: 'localizedSiteUrl', standalone: true })
export class LocalizedSiteUrlPipe implements PipeTransform {
  private readonly supportedLocales = inject(SUPPORTED_LOCALES);
  private readonly locale = resolveActiveLocale(inject(DOCUMENT), inject(LOCALE_ID), this.supportedLocales);

  transform(url: string): string {
    return localizeSiteUrl(url, this.locale, this.supportedLocales);
  }
}
