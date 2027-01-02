import { outputFormatter } from './output-formatter';
import { FALLBACK_OUTPUT_LANGUAGE, type OutputLanguage } from './output-languages';

/**
 * Resolves an ISO 3166-1 alpha-2 code to the official country name in the output language (English by default, aligned
 * with the billing console country dropdown); unknown codes are returned as given.
 */
export function resolveCountryDisplayName(
  iso2: string | undefined | null,
  language: OutputLanguage = FALLBACK_OUTPUT_LANGUAGE,
): string | undefined {
  const code = iso2?.trim().toUpperCase();

  if (!code) {
    return undefined;
  }

  return outputFormatter(language).country(code);
}
