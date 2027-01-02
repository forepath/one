import { Type } from 'class-transformer';
import { IsNumber, Min } from 'class-validator';

import { IsKnownCurrency } from './known-currency.validator';

/**
 * Explicit price of a catalog item in a currency other than EUR (admin editors). The EUR price stays on the item
 * itself; currencies without an explicit price are derived from EUR at the ECB rate of the day.
 */
export class CatalogPriceInputDto {
  @IsKnownCurrency()
  currency!: string;

  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  amount!: number;
}
