import { getName, registerLocale } from 'i18n-iso-countries';

import { OUTPUT_LANGUAGE_LOCALES, type OutputLanguage } from './output-languages';

let countryLocalesRegistered = false;

function ensureCountryLocales(): void {
  if (countryLocalesRegistered) {
    return;
  }

  registerLocale(require('i18n-iso-countries/langs/en.json') as Parameters<typeof registerLocale>[0]);
  registerLocale(require('i18n-iso-countries/langs/de.json') as Parameters<typeof registerLocale>[0]);
  countryLocalesRegistered = true;
}

type DateInput = Date | string | number | null | undefined;

export interface OutputFormatter {
  readonly language: OutputLanguage;
  readonly locale: string;
  /** Calendar date (`19 Dec 2026` / `19.12.2026`); date-only strings (`YYYY-MM-DD`) are taken as calendar days. */
  date(value: DateInput, timeZone?: string): string;
  /** Date and time (`19 Dec 2026, 14:05` / `19.12.2026, 14:05`) in the given time zone (default UTC). */
  dateTime(value: DateInput, timeZone?: string): string;
  /** Time of day (`14:05`). */
  time(value: DateInput, timeZone?: string): string;
  /** Number with fixed fraction digits and grouping (`1,234.50` / `1.234,50`). */
  number(value: number | string | null | undefined, fractionDigits?: number): string;
  /** Amount with exactly two decimals, optionally followed by the currency code (`1,234.50 EUR`). */
  amount(value: number | string | null | undefined, currency?: string | null): string;
  /** Percentage value as given (19 -> `19%` / `19 %`). */
  percent(value: number | string | null | undefined, fractionDigits?: number): string;
  /** Official country name of an ISO 3166-1 alpha-2 code in this language (falls back to the code). */
  country(iso2: string | null | undefined): string;
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function toDate(value: DateInput): { date: Date; dateOnly: boolean } | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  if (typeof value === 'string' && DATE_ONLY.test(value)) {
    return { date: new Date(`${value}T00:00:00Z`), dateOnly: true };
  }

  const date = value instanceof Date ? value : new Date(value);

  return Number.isNaN(date.getTime()) ? null : { date, dateOnly: false };
}

function toNumber(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  const numeric = typeof value === 'number' ? value : Number(value);

  return Number.isFinite(numeric) ? numeric : null;
}

const formatterCache = new Map<OutputLanguage, OutputFormatter>();

/** Locale-aware formatter for one output language (cached). */
export function outputFormatter(language: OutputLanguage): OutputFormatter {
  const cached = formatterCache.get(language);

  if (cached) {
    return cached;
  }

  const locale = OUTPUT_LANGUAGE_LOCALES[language];
  const dateFormat = (timeZone: string) =>
    new Intl.DateTimeFormat(locale, {
      day: '2-digit',
      month: language === 'en' ? 'short' : '2-digit',
      year: 'numeric',
      timeZone,
    });
  const timeFormat = (timeZone: string) =>
    new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone });
  const numberFormats = new Map<number, Intl.NumberFormat>();
  const numberFormat = (digits: number) => {
    let format = numberFormats.get(digits);

    if (!format) {
      format = new Intl.NumberFormat(locale, {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
        useGrouping: true,
      });
      numberFormats.set(digits, format);
    }

    return format;
  };
  const formatter: OutputFormatter = {
    language,
    locale,
    date(value, timeZone) {
      const parsed = toDate(value);

      return parsed ? dateFormat(parsed.dateOnly ? 'UTC' : (timeZone ?? 'UTC')).format(parsed.date) : '';
    },
    dateTime(value, timeZone) {
      const parsed = toDate(value);

      if (!parsed) {
        return '';
      }

      const zone = timeZone ?? 'UTC';

      return `${dateFormat(zone).format(parsed.date)}, ${timeFormat(zone).format(parsed.date)}`;
    },
    time(value, timeZone) {
      const parsed = toDate(value);

      return parsed ? timeFormat(timeZone ?? 'UTC').format(parsed.date) : '';
    },
    number(value, fractionDigits = 0) {
      const numeric = toNumber(value);

      return numeric === null ? '' : numberFormat(fractionDigits).format(numeric);
    },
    amount(value, currency) {
      const numeric = toNumber(value);

      if (numeric === null) {
        return '';
      }

      const text = numberFormat(2).format(numeric);
      const code = currency?.trim().toUpperCase();

      return code ? `${text} ${code}` : text;
    },
    percent(value, fractionDigits) {
      const numeric = toNumber(value);

      if (numeric === null) {
        return '';
      }

      const digits = fractionDigits ?? (Number.isInteger(numeric) ? 0 : 2);
      const text = numberFormat(digits).format(numeric);

      return language === 'de' ? `${text} %` : `${text}%`;
    },
    country(iso2) {
      const code = iso2?.trim().toUpperCase();

      if (!code) {
        return '';
      }

      ensureCountryLocales();

      return getName(code, language, { select: 'official' }) ?? getName(code, language) ?? code;
    },
  };

  formatterCache.set(language, formatter);

  return formatter;
}
