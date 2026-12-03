import type { AttachedMeterResponseDto } from './meter-response.dto';

/**
 * Meter attachment priced in a customer currency (portal). Without a price in that currency (no explicit price and no
 * exchange rate) the unit prices are `null` and `priceUnavailable` is set.
 */
export class CustomerPricedAttachedMeterDto
  implements Omit<AttachedMeterResponseDto, 'defaultUnitPriceNet' | 'unitPriceNetOverride' | 'effectiveUnitPriceNet'>
{
  attachmentId?: string;
  meterId!: string;
  key!: string;
  name!: string;
  description?: string | null;
  unitLabel?: string | null;
  aggregator!: AttachedMeterResponseDto['aggregator'];
  defaultUnitPriceNet!: number | null;
  unitPriceNetOverride?: number | null;
  effectiveUnitPriceNet!: number | null;
  defaultIncludedUsage!: number;
  includedUsageOverride?: number | null;
  effectiveIncludedUsage!: number;
  isActive!: boolean;
  source!: AttachedMeterResponseDto['source'];
  required!: boolean;
  inherited?: boolean;
  /** ISO 4217 code of the unit prices. */
  currency!: string;
  /** No price in `currency`: the unit prices are `null`. */
  priceUnavailable?: boolean;
}
