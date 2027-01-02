import type { CurrencyPrice } from '@decabill/profiles-api';
import type { CurrencyPriceRow } from '@forepath/decabill/frontend/util-contributor-host';
import { DEFAULT_CURRENCY, normalizeCurrency } from '@forepath/shared/shared/util-currency';

/** Editor rows of stored explicit prices. */
export function catalogPriceRows(prices: readonly CurrencyPrice[] | null | undefined): CurrencyPriceRow[] {
  return (prices ?? []).map((price) => ({ currency: price.currency, amount: String(price.amount) }));
}

/**
 * Explicit prices of the editor rows for a save payload: rows without a currency or amount are left out (those
 * currencies stay derived from the base price), the base currency (EUR by default) is never sent (the base price is
 * the item's own field), each currency once (the first row wins).
 */
export function catalogPricesPayload(
  rows: readonly CurrencyPriceRow[] | null | undefined,
  baseCurrency: string = DEFAULT_CURRENCY,
): CurrencyPrice[] {
  const out: CurrencyPrice[] = [];
  const seen = new Set<string>();
  const base = normalizeCurrency(baseCurrency, DEFAULT_CURRENCY);

  for (const row of rows ?? []) {
    const currency = normalizeCurrency(row.currency, '');
    const text = String(row.amount ?? '')
      .trim()
      .replace(',', '.');
    const amount = Number(text);

    if (!currency || currency === base || seen.has(currency) || text === '' || !Number.isFinite(amount)) {
      continue;
    }

    seen.add(currency);
    out.push({ currency, amount });
  }

  return out;
}
