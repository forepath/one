import { resolveAccountingTimezone } from '@forepath/decabill/backend/util-booking-date';
import { FALLBACK_OUTPUT_LANGUAGE, outputFormatter, type OutputLanguage } from '@forepath/shared/backend/util-i18n';

import { BILLING_MESSAGES } from '../../i18n/billing-messages';

/** Duration of work or travel (`1h 30m` / `1 Std. 30 Min.`). */
export function formatProjectEffortReportDuration(
  minutes: number,
  language: OutputLanguage = FALLBACK_OUTPUT_LANGUAGE,
): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;

  return h > 0
    ? BILLING_MESSAGES.translate(language, 'effortReport.hoursMinutes', { hours: h, minutes: m })
    : BILLING_MESSAGES.translate(language, 'effortReport.minutes', { minutes: m });
}

/** Distance in kilometres (whole numbers without, others with one decimal). */
export function formatProjectEffortReportDistance(
  km: number,
  language: OutputLanguage = FALLBACK_OUTPUT_LANGUAGE,
): string {
  const value = outputFormatter(language).number(km, Number.isInteger(km) ? 0 : 1);

  return BILLING_MESSAGES.translate(language, 'effortReport.kilometers', { value });
}

/**
 * Period of a time entry or trip in the bookkeeping time zone: the date once with both times on the same day
 * (`1 Jun 2026 08:00 – 10:30`), else date and time on both ends.
 */
export function formatProjectEffortReportPeriod(
  startedAt: Date,
  endedAt: Date,
  language: OutputLanguage = FALLBACK_OUTPUT_LANGUAGE,
  timeZone: string = resolveAccountingTimezone(),
): string {
  const format = outputFormatter(language);
  const startDay = format.date(startedAt, timeZone);

  if (startDay === format.date(endedAt, timeZone)) {
    return `${startDay} ${format.time(startedAt, timeZone)} – ${format.time(endedAt, timeZone)}`;
  }

  return `${format.dateTime(startedAt, timeZone)} – ${format.dateTime(endedAt, timeZone)}`;
}

/** Reported range (date and time on both ends, bookkeeping time zone). */
export function formatProjectEffortReportRange(
  from: Date,
  to: Date,
  language: OutputLanguage = FALLBACK_OUTPUT_LANGUAGE,
  timeZone: string = resolveAccountingTimezone(),
): string {
  const format = outputFormatter(language);

  return `${format.dateTime(from, timeZone)} – ${format.dateTime(to, timeZone)}`;
}
