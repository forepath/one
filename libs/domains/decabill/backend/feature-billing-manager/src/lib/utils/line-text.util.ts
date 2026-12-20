import { FALLBACK_OUTPUT_LANGUAGE, outputFormatter, type OutputLanguage } from '@forepath/shared/backend';

import { BILLING_MESSAGES } from '../i18n/billing-messages';
import type { BillingOutputLanguageService } from '../services/billing-output-language.service';

/** A generated text that is rendered once the language of the receiving document is known. */
export type LocalizedText = (language: OutputLanguage) => string;

/** Language-less callers (previews, computations, tests) generate English texts. */
export const DEFAULT_LINE_LANGUAGE: OutputLanguage = FALLBACK_OUTPUT_LANGUAGE;

/** System-made line description / note (`lines.*` catalog) in a document language. */
export function lineText(language: OutputLanguage, key: string, params: Record<string, unknown> = {}): string {
  return BILLING_MESSAGES.translate(language, `lines.${key}`, params);
}

/**
 * Language of the customer's next document (invoice, open position texts): the customer's output language, English
 * when the language service is not wired (unit tests).
 */
export async function customerLineLanguage(
  languages: Pick<BillingOutputLanguageService, 'forCustomer'> | null | undefined,
  userId: string | null | undefined,
): Promise<OutputLanguage> {
  return languages ? await languages.forCustomer(userId) : DEFAULT_LINE_LANGUAGE;
}

/** A text given as plain string or rendered per language. */
export function renderLocalizedText<T extends string | null | undefined>(
  text: T | LocalizedText,
  language: OutputLanguage,
): T | string {
  return typeof text === 'function' ? text(language) : text;
}

/** Percent in line texts: up to two decimals without trailing zeros (`15%`, `12.5%`; German `12,5 %`). */
export function formatLinePercent(language: OutputLanguage, percent: number): string {
  const rounded = Math.round(percent * 100) / 100;
  const decimals = Number.isInteger(rounded) ? 0 : Number.isInteger(rounded * 10) ? 1 : 2;
  const text = outputFormatter(language).number(rounded, decimals);

  return language === 'de' ? `${text} %` : `${text}%`;
}
