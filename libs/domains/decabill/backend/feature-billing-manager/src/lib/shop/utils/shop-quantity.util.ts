import { BadRequestException } from '@nestjs/common';

import type { InventoryArticleEntity } from '../../inventory/entities/inventory-article.entity';

const toMilli = (value: number | string) => Math.round(Number(value) * 1000);
/** Units that may be ordered in fractions; every other unit (pieces, packs, ...) only in whole numbers. */
const FRACTIONAL_UNITS = ['kg', 'g', 'l', 'ml', 'm', 'm2', 'm3'];

/** Quantity rules of a shop article (maximum per order, whole units for countable articles); 400 otherwise. */
export function assertShopQuantity(
  article: Pick<InventoryArticleEntity, 'shopMaxQuantityPerOrder' | 'shopTitle' | 'name' | 'unit'>,
  quantity: number,
): void {
  const max = article.shopMaxQuantityPerOrder;

  if (max !== null && max !== undefined && toMilli(quantity) > toMilli(max)) {
    throw new BadRequestException(`At most ${Number(max)} of ${article.shopTitle || article.name} per order`);
  }

  if (!FRACTIONAL_UNITS.includes(article.unit) && toMilli(quantity) % 1000 !== 0) {
    throw new BadRequestException(`${article.shopTitle || article.name} can only be ordered in whole units`);
  }
}
