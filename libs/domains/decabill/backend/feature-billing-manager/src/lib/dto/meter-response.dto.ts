import { type CatalogCurrencyPriceDto, type CatalogPriceDto } from '@decabill/tax-currency-api';
import type { MeterAggregator } from '@forepath/decabill/backend/util-contributor-host';

import type { UsageAttachmentType } from '../entities/usage-record.entity';

export class MeterResponseDto {
  id!: string;
  key!: string;
  name!: string;
  description?: string | null;
  unitLabel?: string | null;
  aggregator!: MeterAggregator;
  defaultUnitPriceNet!: number;
  defaultIncludedUsage!: number;
  isActive!: boolean;
  createdAt!: Date;
  updatedAt!: Date;
  /** Admin: explicit default unit prices (net) in currencies other than EUR. */
  prices?: CatalogPriceDto[];
  /** Admin: effective default unit price per relevant currency (explicit or derived from EUR, `null` without rate). */
  currencyPrices?: CatalogCurrencyPriceDto[];
}

export class AttachedMeterResponseDto {
  /** Id of the link row (plan / service type / addon meter); target of the override's currency prices. */
  attachmentId?: string;
  meterId!: string;
  key!: string;
  name!: string;
  description?: string | null;
  unitLabel?: string | null;
  aggregator!: MeterAggregator;
  defaultUnitPriceNet!: number;
  unitPriceNetOverride?: number | null;
  effectiveUnitPriceNet!: number;
  defaultIncludedUsage!: number;
  includedUsageOverride?: number | null;
  effectiveIncludedUsage!: number;
  isActive!: boolean;
  source!: 'manual' | 'module' | 'provider';
  required!: boolean;
  /** True when the meter comes from the plan's service type (not a direct plan link). */
  inherited?: boolean;
  /** Explicit unit prices (net) of the override in currencies other than EUR (only with an own unit price). */
  prices?: CatalogPriceDto[];
  /** Customer cloud price set: own unit price (null ⇒ standard; provider meters are then not charged). */
  customerCloudUnitPriceNetOverride?: number | null;
  customerCloudIncludedUsageOverride?: number | null;
  /** Unit price on customer cloud subscriptions (EUR). */
  customerCloudEffectiveUnitPriceNet?: number;
  customerCloudEffectiveIncludedUsage?: number;
  /** Explicit customer cloud unit prices in currencies other than EUR (only with an own customer cloud unit price). */
  customerCloudPrices?: CatalogPriceDto[];
}

export class SubscriptionMeterSummaryDto {
  meterId!: string;
  key!: string;
  name!: string;
  unitLabel?: string | null;
  aggregator!: MeterAggregator;
  attachmentType!: UsageAttachmentType;
  addonId?: string | null;
  addonName?: string | null;
  effectiveUnitPriceNet!: number;
  effectiveIncludedUsage!: number;
  aggregatedValue!: number;
  billableValue!: number;
  estimatedChargeNet!: number;
  /** ISO 4217 code of `effectiveUnitPriceNet` / `estimatedChargeNet` (the subscription currency). */
  currency?: string;
  /** No unit price in `currency` right now (no exchange rate): the amounts are 0 and only indicative. */
  priceUnavailable?: boolean;
  entryCount!: number;
  periodStart?: Date | null;
  periodEnd?: Date | null;
}

export class UsageMeterEntryResponseDto {
  id!: string;
  subscriptionId!: string;
  meterId!: string;
  value!: number;
  attachmentType!: UsageAttachmentType;
  addonId?: string | null;
  periodStart!: Date;
  periodEnd!: Date;
  usageSource!: string;
  usagePayload!: Record<string, unknown>;
  createdAt!: Date;
}

export class PaginatedUsageMeterEntriesResponseDto {
  items!: UsageMeterEntryResponseDto[];
  total!: number;
  limit!: number;
  offset!: number;
}
