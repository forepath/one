/**
 * Locale of the current locale build: the first segment of its `<base href="/de/">` (per bundle, and the prefix the
 * servers route by), else the language of `LOCALE_ID`. `LOCALE_ID` alone is not reliable during on-demand SSR,
 * where every locale bundle runs in one process and `$localize.locale` is global. `null` when neither is one of
 * `knownLocales`.
 */
export function resolveActiveLocale(
  document: Pick<Document, 'querySelector'>,
  localeId: string,
  knownLocales: readonly string[],
): string | null {
  const baseSegment = (document.querySelector('base')?.getAttribute('href') ?? '')
    .split('/')
    .filter(Boolean)[0]
    ?.toLowerCase();

  if (baseSegment && knownLocales.includes(baseSegment)) {
    return baseSegment;
  }

  const locale = localeId.toLowerCase();

  if (knownLocales.includes(locale)) {
    return locale;
  }

  const language = locale.split('-')[0];

  return knownLocales.includes(language) ? language : null;
}
