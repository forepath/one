import type { FxUnconverted } from '../accounting/services/accounting-fx.service';

/**
 * Helpers for report queries that add up amounts of several currencies. Amounts are converted with the SQL function
 * `billing_fx_convert(amount, currency, target, date)` (NULL without a rate of at most 14 days before the date); amounts
 * without a rate are left out of the totals and listed per currency instead (see {@link FxUnconverted}).
 */

/** Named TypeORM parameter that carries the target currency of a report query. */
export const FX_TARGET_PARAM = 'fxTarget';

/**
 * SQL expression converting `amount` (in `currency`) into the target currency at `date` (a SQL `date` expression).
 * `target` is a SQL expression too: a TypeORM parameter (default `:fxTarget`) or a positional one such as `$2`.
 */
export function fxConvertSql(amount: string, currency: string, date: string, target = `:${FX_TARGET_PARAM}`): string {
  return `billing_fx_convert(${amount}, ${currency}, CAST(${target} AS text), ${date})`;
}

/** Cent-rounded amount (sign kept). */
export function roundFxAmount(value: number): number {
  const cents = Math.round(Math.abs(value) * 100);

  return (value < 0 ? -cents : cents) / 100;
}

/** Raw `{ currency, amount }` rows (any numeric representation) as a sorted unconverted list without zero amounts. */
export function toUnconverted(
  rows: Array<{ currency: string | null; amount: string | number | null }> | null | undefined,
): FxUnconverted[] {
  return mergeUnconverted(
    (rows ?? []).map((row) => ({
      currency: String(row.currency ?? '').toUpperCase(),
      amount: Number(row.amount ?? 0),
    })),
  );
}

/** Adds up several unconverted lists per currency (sorted by currency, zero amounts dropped). */
export function mergeUnconverted(...lists: Array<FxUnconverted[] | null | undefined>): FxUnconverted[] {
  const byCurrency = new Map<string, number>();

  for (const list of lists) {
    for (const item of list ?? []) {
      const currency = item.currency.trim().toUpperCase();

      if (!currency) {
        continue;
      }

      byCurrency.set(currency, (byCurrency.get(currency) ?? 0) + (Number(item.amount) || 0));
    }
  }

  return [...byCurrency.entries()]
    .map(([currency, amount]) => ({ currency, amount: roundFxAmount(amount) }))
    .filter((item) => item.amount !== 0)
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

/**
 * Combines unconverted lists of figures that can contain the same documents (e.g. open receivables and revenue of the
 * period): per currency the largest amount, so one document missing from several figures is not counted twice.
 */
export function maxUnconverted(...lists: Array<FxUnconverted[] | null | undefined>): FxUnconverted[] {
  const byCurrency = new Map<string, number>();

  for (const list of lists) {
    for (const item of mergeUnconverted(list)) {
      const current = byCurrency.get(item.currency);

      if (current === undefined || Math.abs(item.amount) > Math.abs(current)) {
        byCurrency.set(item.currency, item.amount);
      }
    }
  }

  return mergeUnconverted([...byCurrency.entries()].map(([currency, amount]) => ({ currency, amount })));
}
