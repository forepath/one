import {
  FALLBACK_OUTPUT_LANGUAGE,
  normalizeOutputLanguage,
  outputFormatter,
  type OutputLanguage,
} from '@forepath/shared/backend';

import { BILLING_MESSAGES } from '../i18n/billing-messages';

export function toAmount(value: number | string | null | undefined): number {
  const amount = Number(value);

  return Number.isFinite(amount) ? amount : 0;
}

/** Machine format with two decimals (`1234.50`); documents use {@link formatDocumentAmount}. */
export function formatAmount(value: number | string | null | undefined): string {
  return toAmount(value).toFixed(2);
}

/**
 * Frozen output language of an issued document (`language` column); documents issued before multi-language outputs
 * (no language) are English. Same rule as `BillingOutputLanguageService.ofRecord`.
 */
export function documentLanguageOf(record: { language?: string | null } | null | undefined): OutputLanguage {
  return normalizeOutputLanguage(record?.language) ?? FALLBACK_OUTPUT_LANGUAGE;
}

/** Catalog label of an enum value (`invoice.status.paid`); values without a label are printed as given. */
export function documentEnumLabel(language: OutputLanguage, prefix: string, value: string | null | undefined): string {
  if (!value) {
    return '';
  }

  const key = `${prefix}.${value}`;

  return BILLING_MESSAGES.has(key) ? BILLING_MESSAGES.translate(language, key) : value.replace(/_/g, ' ');
}

/** Amount with two decimals and the grouping of the document language (`1,234.50` / `1.234,50`). */
export function formatDocumentAmount(value: number | string | null | undefined, language: OutputLanguage): string {
  return outputFormatter(language).number(toAmount(value), 2);
}

/** Calendar date in the document language (`19 Dec 2026` / `19.12.2026`). */
export function formatDocumentDate(
  value: Date | string | null | undefined,
  language: OutputLanguage,
): string | undefined {
  return outputFormatter(language).date(value) || undefined;
}

/** "Service date" for a single day, else "Service period" with an en-dash range, in the document language. */
export function formatServicePeriod(
  period: { periodStart: Date; periodEnd: Date } | null | undefined,
  language: OutputLanguage = FALLBACK_OUTPUT_LANGUAGE,
): { label: string; value: string } | undefined {
  const start = formatDocumentDate(period?.periodStart, language);
  const end = formatDocumentDate(period?.periodEnd, language);

  if (!start || !end) {
    return undefined;
  }

  const t = BILLING_MESSAGES.forLanguage(language);

  return start === end
    ? { label: t('invoice.pdf.serviceDate'), value: start }
    : { label: t('invoice.pdf.servicePeriod'), value: `${start} – ${end}` };
}

/** ISO calendar date (`2026-06-01`), used where machine-readable dates are needed. */
export function formatDate(value: Date | string | null | undefined): string | undefined {
  if (!value) {
    return undefined;
  }

  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }

  return String(value).slice(0, 10);
}
