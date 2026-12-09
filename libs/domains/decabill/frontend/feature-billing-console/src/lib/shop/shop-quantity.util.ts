import { formatInventoryQuantity } from '../inventory/inventory-labels';
import { numberInputValue } from '../optional-number-input.util';

/** Units counted in whole items (no fractions). */
const WHOLE_UNITS = new Set(['piece', 'pack', 'box', 'pallet', 'set']);

/** Upper bound of one order line (as the API validates). */
export const SHOP_MAX_QUANTITY_PER_LINE = 10_000;

export function isWholeShopUnit(unit: string): boolean {
  return WHOLE_UNITS.has(unit);
}

export function shopQuantityStep(unit: string): string {
  return isWholeShopUnit(unit) ? '1' : '0.001';
}

export function shopMinimumQuantity(unit: string): number {
  return isWholeShopUnit(unit) ? 1 : 0.001;
}

/** Quantity as the input shows it (at most three decimals). */
export function formatShopQuantityInput(quantity: number): string {
  return String(Math.round(quantity * 1000) / 1000);
}

/**
 * Validation of an article quantity input (the control reports strings): positive, whole units where the unit is
 * counted, and within the per-order maximum (`alreadyInCart` is added, e.g. when adding to an existing cart line).
 */
export function shopQuantityError(
  unit: string,
  value: string | number | null | undefined,
  maxQuantityPerOrder: number | null | undefined,
  alreadyInCart = 0,
): string | null {
  const quantity = numberInputValue(value);

  if (quantity === null || quantity <= 0) {
    return $localize`:@@featureShop-quantityInvalid:Enter a quantity greater than zero.`;
  }

  if (isWholeShopUnit(unit) && !Number.isInteger(quantity)) {
    return $localize`:@@featureShop-quantityWholeUnits:Enter whole units.`;
  }

  const max = maxQuantityPerOrder ?? SHOP_MAX_QUANTITY_PER_LINE;

  if (quantity + alreadyInCart > max) {
    return $localize`:@@featureShop-quantityMax:At most ${formatInventoryQuantity(max, unit)}:quantity: per order.`;
  }

  return null;
}
