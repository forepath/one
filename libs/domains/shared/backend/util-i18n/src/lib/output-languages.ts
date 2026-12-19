/**
 * Languages backend outputs (PDFs, emails, generated XML texts) can be produced in. Adding a language means adding it
 * here, giving it a locale and adding a complete message catalog for every catalog owner (key parity specs enforce
 * that).
 */
export const OUTPUT_LANGUAGES = ['en', 'de'] as const;

export type OutputLanguage = (typeof OUTPUT_LANGUAGES)[number];

/** Final fallback of every resolution chain. */
export const FALLBACK_OUTPUT_LANGUAGE: OutputLanguage = 'en';

/** BCP 47 locale used for formatting per language (dates, numbers). */
export const OUTPUT_LANGUAGE_LOCALES: Readonly<Record<OutputLanguage, string>> = {
  en: 'en-GB',
  de: 'de-DE',
};

export function isOutputLanguage(value: unknown): value is OutputLanguage {
  return typeof value === 'string' && (OUTPUT_LANGUAGES as readonly string[]).includes(value);
}

/**
 * Normalizes user input or stored values (`DE`, `de-DE`, ` de `) to a supported language, or `null` when the value is
 * empty or not supported.
 */
export function normalizeOutputLanguage(value: unknown): OutputLanguage | null {
  if (typeof value !== 'string') {
    return null;
  }

  const primary = value.trim().toLowerCase().split(/[-_]/)[0] ?? '';

  return isOutputLanguage(primary) ? primary : null;
}

/**
 * First supported language of the candidates (most specific first, e.g. profile language, tenant default, global
 * default), else {@link FALLBACK_OUTPUT_LANGUAGE}.
 */
export function resolveOutputLanguage(...candidates: unknown[]): OutputLanguage {
  for (const candidate of candidates) {
    const language = normalizeOutputLanguage(candidate);

    if (language) {
      return language;
    }
  }

  return FALLBACK_OUTPUT_LANGUAGE;
}
