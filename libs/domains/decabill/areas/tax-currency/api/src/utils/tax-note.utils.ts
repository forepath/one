import { TAX_NOTES } from '../constants/tax-notes.constants';
import type { TaxNoteLanguage } from '../types/tax-treatment.types';

const LANGUAGES = Object.keys(TAX_NOTES) as TaxNoteLanguage[];
const isTaxNoteKey = (key: string): key is keyof (typeof TAX_NOTES)['en'] => Object.hasOwn(TAX_NOTES.en, key);

/** Sentence of a treatment, or an empty text for treatments without one. */
export function taxNoteText(noteKey: string, language: TaxNoteLanguage = 'en'): string {
  return isTaxNoteKey(noteKey) ? TAX_NOTES[language][noteKey] : '';
}

/**
 * The tax note of a document in its language: a generated sentence in any language becomes the same sentence in
 * `language`, and any other note stays as typed. Documents keep the result when they are issued.
 */
export function localizeTaxNote(note: string | null | undefined, language: TaxNoteLanguage): string | null {
  const trimmed = note?.trim();

  if (!trimmed) return note ?? null;

  const noteKey = Object.keys(TAX_NOTES.en).find((key) =>
    LANGUAGES.some((candidate) => taxNoteText(key, candidate) === trimmed),
  );

  return noteKey ? taxNoteText(noteKey, language) : (note ?? null);
}
