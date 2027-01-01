import { numberInputValue } from '@forepath/shared/frontend/util-number-input';

import { formatInventoryQuantity } from '../inventory/inventory-labels';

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

/** Stock of an article as the shop shows it (unknown when the server did not send it). */
export interface ShopStockInfo {
  availableQuantity?: number;
  allowsBackorder?: boolean;
}

/** "12 pcs available": the quantity that can be bought from stock right now (null when unknown). */
export function shopAvailableLabel(stock: ShopStockInfo, unit: string): string | null {
  if (stock.availableQuantity === undefined) {
    return null;
  }

  return $localize`:@@featureShop-availableQuantity:${formatInventoryQuantity(stock.availableQuantity, unit)}:quantity: available`;
}

/** The quantity (plus what is in the cart already) exceeds the stock and becomes a backorder. */
export function shopExceedsStockAsBackorder(
  stock: ShopStockInfo,
  value: string | number | null | undefined,
  alreadyInCart = 0,
): boolean {
  const quantity = numberInputValue(value);

  return (
    stock.allowsBackorder === true &&
    stock.availableQuantity !== undefined &&
    quantity !== null &&
    quantity + alreadyInCart > stock.availableQuantity
  );
}

/**
 * Validation of an article quantity input (the control reports strings): positive, whole units where the unit is
 * counted, within the per-order maximum and, for articles without backorders, within the stock (`alreadyInCart` is
 * added, e.g. when adding to an existing cart line). The server checks the same on adding and changing.
 */
export function shopQuantityError(
  unit: string,
  value: string | number | null | undefined,
  maxQuantityPerOrder: number | null | undefined,
  alreadyInCart = 0,
  stock: ShopStockInfo | null = null,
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

  if (
    stock &&
    stock.allowsBackorder === false &&
    stock.availableQuantity !== undefined &&
    quantity + alreadyInCart > stock.availableQuantity
  ) {
    const left = Math.max(0, Math.round((stock.availableQuantity - alreadyInCart) * 1000) / 1000);

    return alreadyInCart > 0
      ? $localize`:@@featureShop-quantityStockWithCart:Only ${formatInventoryQuantity(left, unit)}:quantity: more available (${formatInventoryQuantity(alreadyInCart, unit)}:inCart: in the cart).`
      : $localize`:@@featureShop-quantityStock:Only ${formatInventoryQuantity(stock.availableQuantity, unit)}:quantity: available.`;
  }

  return null;
}
