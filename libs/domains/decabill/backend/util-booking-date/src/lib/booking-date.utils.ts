import { resolveSettingValue } from '@forepath/shared/backend/util-settings-overrides';

export function resolveAccountingTimezone(): string {
  const tz = (
    resolveSettingValue('BILLING_ACCOUNTING_TIMEZONE') ??
    resolveSettingValue('BILLING_DATEV_EXPORT_TIMEZONE') ??
    'Europe/Berlin'
  ).trim();

  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz });

    return tz;
  } catch {
    return 'Europe/Berlin';
  }
}

/** Calendar date of a timestamp in the bookkeeping time zone (a payment at 00:30 Berlin time is that day). */
export function toBookingDate(value: Date | string | null | undefined, timeZone = resolveAccountingTimezone()): string {
  if (!value) {
    return isoToday(timeZone);
  }

  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value;
  }

  const date = typeof value === 'string' ? new Date(value) : value;

  if (Number.isNaN(date.getTime())) {
    return isoToday(timeZone);
  }

  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

export function isoToday(timeZone = resolveAccountingTimezone()): string {
  return toBookingDate(new Date(), timeZone);
}
