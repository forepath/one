import type { CurrencyPrice } from '@decabill/profiles-api';
import { normalizeCurrency } from '@forepath/shared/shared/util-currency';

const toKey = (prices: readonly CurrencyPrice[]): string =>
  prices
    .map(({ currency, amount }) => `${normalizeCurrency(currency, '')}:${Number(amount)}`)
    .sort()
    .join('|');

/** The order does not matter. */
export const isSameCurrencyPrices = (a: readonly CurrencyPrice[], b: readonly CurrencyPrice[]): boolean =>
  toKey(a) === toKey(b);
