import { billingLocale } from '@forepath/decabill/frontend/ui-billing-format';
import { knownCurrencyOptions } from '@forepath/decabill/frontend/ui-currency';
import { isKnownCurrency, normalizeCurrency } from '@forepath/shared/shared/util-currency';

import type { ExchangeRateForm } from '../types/exchange-rates.types';

const MIN_NAME_SEARCH_LENGTH = 3;
const MAX_SEARCH_CODES = 60;

/**
 * Search of the rate list: the text itself (code, source, date) and the codes whose localized currency name contains it
 * ("dollar" also finds USD, AUD and CAD).
 */
export function createRateSearch(search: string | undefined): { search?: string; searchCodes?: string[] } {
  const term = search?.trim();

  if (!term) return {};

  const lower = term.toLocaleLowerCase();
  const searchCodes =
    term.length >= MIN_NAME_SEARCH_LENGTH
      ? knownCurrencyOptions()
          .filter((option) => option.name.toLocaleLowerCase().includes(lower))
          .map((option) => option.code)
          .slice(0, MAX_SEARCH_CODES)
      : [];

  return searchCodes.length > 0 ? { search: term, searchCodes } : { search: term };
}

/** Rate per 1 EUR with up to six decimals (rates of the ECB have at most four significant ones). */
export function formatExchangeRate(value: number | string | null | undefined): string {
  const rate = typeof value === 'string' ? Number(value) : value;

  if (rate === null || rate === undefined || !Number.isFinite(rate)) return '-';

  return new Intl.NumberFormat(billingLocale(), { minimumFractionDigits: 4, maximumFractionDigits: 6 }).format(rate);
}

/** A rate needs a known currency other than EUR, a date and a positive value. */
export function isValidRate(form: ExchangeRateForm): boolean {
  const currency = normalizeCurrency(form.currency, '');

  return isKnownCurrency(currency) && currency !== 'EUR' && !!form.rateDate && Number(form.rate) > 0;
}
