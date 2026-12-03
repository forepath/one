/** Amount a report left out for lack of an exchange rate (original currency and amount). */
export interface FxUnconvertedItem {
  currency: string;
  amount: number;
}

/**
 * Combines the `unconverted` lists of several responses shown on one page whose figures can contain the same
 * documents (e.g. turnover and dunning): per currency the largest amount, so one document is not listed twice.
 * Sorted by currency; zero amounts are dropped.
 */
export function largestUnconvertedPerCurrency(
  ...lists: Array<readonly FxUnconvertedItem[] | null | undefined>
): FxUnconvertedItem[] {
  const byCurrency = new Map<string, number>();

  for (const list of lists) {
    for (const item of list ?? []) {
      const amount = Number(item.amount) || 0;
      const current = byCurrency.get(item.currency);

      if (amount !== 0 && (current === undefined || Math.abs(amount) > Math.abs(current))) {
        byCurrency.set(item.currency, amount);
      }
    }
  }

  return [...byCurrency.entries()]
    .map(([currency, amount]) => ({ currency, amount }))
    .sort((a, b) => a.currency.localeCompare(b.currency));
}
