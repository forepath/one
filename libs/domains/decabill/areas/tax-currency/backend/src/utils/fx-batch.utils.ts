import type { DatedAmount, FxBatch, FxRate, FxUnconverted } from '@decabill/tax-currency-api';

import { roundCents } from './amounts.utils';

/** Converts many amounts into `target`. `findRate` is asked once per currency and day. */
export function createFxBatch(
  target: string,
  findRate: (currency: string, date: string) => Promise<FxRate | null>,
): FxBatch {
  const rates = new Map<string, Promise<FxRate | null>>();
  const missing = new Map<string, number>();
  const convert = async (amount: number, currency: string | null | undefined, date: string): Promise<number | null> => {
    const value = Number(amount) || 0;
    const from = (currency || target).trim().toUpperCase();

    if (from === target || value === 0) return roundCents(value);

    const key = `${from}|${date}`;
    const lookup = rates.get(key) ?? findRate(from, date);

    rates.set(key, lookup);

    const rate = await lookup;

    if (!rate) {
      missing.set(from, roundCents((missing.get(from) ?? 0) + value));

      return null;
    }

    return roundCents(value / rate.rate);
  };

  return {
    currency: target,
    convert,
    async sum(items: Iterable<DatedAmount>): Promise<number> {
      let total = 0;

      for (const { amount, currency, date } of items) {
        total += (await convert(Number(amount ?? 0), currency, date)) ?? 0;
      }

      return roundCents(total);
    },
    unconverted(): FxUnconverted[] {
      return [...missing]
        .filter(([, amount]) => amount !== 0)
        .map(([currency, amount]) => ({ currency, amount }))
        .sort((a, b) => a.currency.localeCompare(b.currency));
    },
  };
}
