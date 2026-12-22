import { isPlatformBrowser } from '@angular/common';
import { inject, Injectable, LOCALE_ID, PLATFORM_ID } from '@angular/core';

import { ENVIRONMENT } from './environment.token';
import { normalizeSupportedLocales, SUPPORTED_LOCALES } from './supported-locales';

export interface LocaleOption {
  code: string;
  label: string;
}

/** Native names of the locales the apps ship; other locales fall back to `Intl.DisplayNames`. */
const LOCALE_LABELS: Readonly<Record<string, string>> = {
  en: 'English',
  de: 'Deutsch',
};

/**
 * Native display name of a locale code (`de` → `Deutsch`), the code itself when the runtime cannot name it.
 */
export function getLocaleLabel(code: string): string {
  const known = LOCALE_LABELS[code];

  if (known) {
    return known;
  }

  try {
    const name = new Intl.DisplayNames([code], { type: 'language' }).of(code);

    // Unknown codes come back unchanged: keep them as they are.
    return name && name.toLowerCase() !== code.toLowerCase()
      ? name.charAt(0).toLocaleUpperCase(code) + name.slice(1)
      : code;
  } catch {
    return code;
  }
}

@Injectable({
  providedIn: 'root',
})
export class LocaleService {
  private environment = inject(ENVIRONMENT);
  private platformId = inject(PLATFORM_ID);
  private localeId = inject(LOCALE_ID);
  private supportedLocales = inject(SUPPORTED_LOCALES);

  /**
   * Locales of the build (`SUPPORTED_LOCALES`); the active locale alone when the build does not declare them.
   */
  private get availableLocales(): LocaleOption[] {
    const codes = this.supportedLocales.length
      ? this.supportedLocales
      : normalizeSupportedLocales([this.localeId.split('-')[0]]);

    return codes.map((code) => ({ code, label: getLocaleLabel(code) }));
  }

  /**
   * Returns the list of available locales for the language switcher.
   */
  getAvailableLocales(): LocaleOption[] {
    return this.availableLocales;
  }

  /**
   * Returns the current locale code from the URL path (e.g. 'en' or 'de').
   * Returns the first available locale if no locale is present in the path.
   */
  getCurrentLocale(): string {
    const availableLocales = this.availableLocales;

    if (!isPlatformBrowser(this.platformId)) {
      return availableLocales[0]?.code ?? this.localeId;
    }

    const pathSegments = window.location.pathname.split('/').filter(Boolean);
    const firstSegment = pathSegments[0] ?? '';
    const isLocale = availableLocales.some((loc) => loc.code === firstSegment);

    return isLocale ? firstSegment : (availableLocales[0]?.code ?? this.localeId);
  }

  /**
   * Builds the full URL for switching to the given language.
   * Redirects to /{langCode}/{currentRoute}?{currentQueryParams}
   * Preserves hash fragment if present.
   */
  getLanguageSwitchUrl(langCode: string): string {
    if (!isPlatformBrowser(this.platformId)) {
      return '/';
    }

    const pathSegments = window.location.pathname.split('/').filter(Boolean);
    const firstSegment = pathSegments[0] ?? '';
    const isFirstSegmentLocale = this.availableLocales.some((loc) => loc.code === firstSegment);
    const currentRoute = isFirstSegmentLocale ? pathSegments.slice(1).join('/') : pathSegments.join('/');
    const queryString = window.location.search ? window.location.search : '';
    const hash = window.location.hash ? window.location.hash : '';
    // The locale home keeps its trailing slash, like its canonical URL (`/de/`).
    const path = currentRoute ? `/${langCode}/${currentRoute}` : `/${langCode}/`;

    return `${window.location.origin}${path}${queryString}${hash}`;
  }
}
