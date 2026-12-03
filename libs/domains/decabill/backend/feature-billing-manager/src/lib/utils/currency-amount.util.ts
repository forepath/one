import { DEFAULT_CURRENCY, currencyMinorUnits, normalizeCurrency } from '@forepath/shared/shared/util-currency';

/**
 * Smallest amount worth billing in `currency`: one unit of its smallest coin (EUR/USD 0.01, JPY 1, KWD 0.001).
 * Missing currency → EUR (0.01, the former fixed floor).
 */
export function minBillableAmount(currency?: string | null): number {
  return 1 / 10 ** currencyMinorUnits(normalizeCurrency(currency));
}

/**
 * Rounds a money amount to the minor units of `currency` (`Math.round(value × 10^minor) / 10^minor`). For EUR this is
 * exactly the former `Math.round(value * 100) / 100`, so EUR amounts stay byte-identical.
 */
export function roundCurrencyAmount(value: number, currency?: string | null): number {
  const factor = 10 ** currencyMinorUnits(normalizeCurrency(currency));

  return Math.round(value * factor) / factor;
}

/** Formats an amount with the decimals of its currency (EUR/USD 2, JPY 0, KWD 3). */
export function formatCurrencyAmount(value: number, currency?: string | null): string {
  return value.toFixed(currencyMinorUnits(normalizeCurrency(currency)));
}

/**
 * `{ currency }` for rows whose `currency` column defaults to EUR (subscriptions, open positions, subscription
 * addons): set for other currencies only, so EUR rows are written exactly as before (DB default).
 */
export function openPositionCurrency(currency?: string | null): { currency?: string } {
  const code = normalizeCurrency(currency);

  return code === DEFAULT_CURRENCY ? {} : { currency: code };
}
