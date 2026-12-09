import type { TaxCategory } from '../../constants/tax-category.constants';

/** One share of the shipping charge: its tax category and net amount (minor-unit rounded). */
export interface ShippingShare {
  taxCategory: TaxCategory;
  net: number;
}

const toCents = (value: number) => Math.round(value * 100);

/**
 * Splits the shipping charge over the tax categories of the goods, proportional to their net value (shipping follows
 * the goods' VAT; with mixed rates it is shared proportionally). Rounding differences go to the largest share, so the
 * shares always add up to `net`. Goods without value (or none at all) put everything on the first category given, or
 * on `fallback`.
 */
export function splitShippingByTaxCategory(
  net: number,
  goods: ReadonlyArray<{ taxCategory: TaxCategory; net: number }>,
  fallback: TaxCategory,
): ShippingShare[] {
  const total = toCents(net);

  if (total <= 0) {
    return [];
  }

  const byCategory = new Map<TaxCategory, number>();

  for (const line of goods) {
    byCategory.set(line.taxCategory, (byCategory.get(line.taxCategory) ?? 0) + Math.max(0, toCents(line.net)));
  }

  const value = [...byCategory.values()].reduce((sum, cents) => sum + cents, 0);

  if (value <= 0) {
    return [{ taxCategory: goods[0]?.taxCategory ?? fallback, net: total / 100 }];
  }

  const shares = [...byCategory.entries()]
    .filter(([, cents]) => cents > 0)
    .map(([taxCategory, cents]) => ({ taxCategory, cents: Math.floor((total * cents) / value) }));
  const rest = total - shares.reduce((sum, share) => sum + share.cents, 0);
  const largest = shares.reduce((best, share) => (share.cents > best.cents ? share : best), shares[0]!);

  largest.cents += rest;

  return shares
    .filter((share) => share.cents > 0)
    .map((share) => ({ taxCategory: share.taxCategory, net: share.cents / 100 }));
}

/** Total weight of goods in kg (articles without a weight count as 0). */
export function goodsWeightKg(
  lines: ReadonlyArray<{ weightKg: number | string | null | undefined; quantity: number }>,
): number {
  const grams = lines.reduce(
    (sum, line) => sum + Math.round(Number(line.weightKg ?? 0) * 1000) * Number(line.quantity),
    0,
  );

  return Math.round(grams) / 1000;
}
