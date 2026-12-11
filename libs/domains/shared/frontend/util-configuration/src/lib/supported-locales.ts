import { InjectionToken } from '@angular/core';

/**
 * Locales of the localized build, injected by the Angular `define` build option of each web app
 * (`[sourceLocale, ...Object.keys(i18n.locales)]` of its `project.json`; a workspace spec in `tools/seo` keeps the
 * two in step). The servers discover the same set from the locale folders of the build output.
 */
declare const NG_SUPPORTED_LOCALES: readonly string[] | undefined;

const LANGUAGE_SUBTAG = /^[a-z]{2,3}$/;
const REGION_OR_VARIANT_SUBTAG = /^[a-z0-9]{2,8}$/;

/** Locale codes are lowercase language tags (`en`, `de`, `pt-br`); anything else is ignored. */
function isLocaleCode(code: string): boolean {
  const [language = '', ...subtags] = code.split('-');

  return LANGUAGE_SUBTAG.test(language) && subtags.every((subtag) => REGION_OR_VARIANT_SUBTAG.test(subtag));
}

/**
 * Normalizes a locale list: lowercase, valid codes only, no duplicates, order kept.
 */
export function normalizeSupportedLocales(locales: readonly unknown[] | null | undefined): string[] {
  const result: string[] = [];

  for (const locale of locales ?? []) {
    if (typeof locale !== 'string') {
      continue;
    }

    const code = locale.trim().toLowerCase();

    if (isLocaleCode(code) && !result.includes(code)) {
      result.push(code);
    }
  }

  return result;
}

/**
 * The build's locale list from the `NG_SUPPORTED_LOCALES` define; empty when the build does not set it
 * (unit tests, non-localized builds).
 */
export function readBuildSupportedLocales(): string[] {
  return typeof NG_SUPPORTED_LOCALES === 'undefined' ? [] : normalizeSupportedLocales(NG_SUPPORTED_LOCALES);
}

/** Locales the app is built and served in (language switcher, hreflang alternates). */
export const SUPPORTED_LOCALES = new InjectionToken<readonly string[]>('SUPPORTED_LOCALES', {
  providedIn: 'root',
  factory: readBuildSupportedLocales,
});
