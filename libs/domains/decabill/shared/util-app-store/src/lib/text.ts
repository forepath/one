import { z } from 'zod';

/** Localized text: a plain string (English) or `{ en, de? }`. */
export const localizedTextSchema = z.union([
  z.string().min(1).max(2000),
  z.object({ en: z.string().min(1).max(2000), de: z.string().min(1).max(2000).optional() }).strict(),
]);

export type LocalizedText = z.infer<typeof localizedTextSchema>;

/** Normalized form (`{ en, de? }`). */
export interface LocalizedTextValue {
  en: string;
  de?: string;
}

export function normalizeText(text: LocalizedText | undefined): LocalizedTextValue | undefined {
  if (text === undefined) return undefined;

  return typeof text === 'string' ? { en: text } : { en: text.en, ...(text.de ? { de: text.de } : {}) };
}

/** Text in the given locale (falls back to English). */
export function textIn(text: LocalizedText | LocalizedTextValue | undefined, locale: string): string {
  if (text === undefined) return '';

  if (typeof text === 'string') return text;

  return (locale.toLowerCase().startsWith('de') ? text.de : undefined) ?? text.en;
}
