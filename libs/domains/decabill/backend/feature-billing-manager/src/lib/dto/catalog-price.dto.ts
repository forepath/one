import { IsKnownCurrency } from '@forepath/shared/backend/util-currency-input';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsNumber, IsOptional, IsUUID, Min } from 'class-validator';

import { CATALOG_PRICE_PREVIEW_TARGET_TYPES, CatalogPriceTargetType } from '../constants/catalog-price.constants';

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

/** Explicit price as stored (`billing_catalog_prices`). */
export interface CatalogPriceDto {
  currency: string;
  amount: number;
}

/**
 * Effective price of an item in one currency: `explicit` (set by hand) or `derived` (EUR price × ECB rate of today).
 * `amount` and `source` are `null` when the price would be derived but no exchange rate exists.
 */
export interface CatalogCurrencyPriceDto {
  currency: string;
  amount: number | null;
  source: 'explicit' | 'derived' | null;
  /** Derived only: units of `currency` per 1 EUR. */
  rate?: number;
  /** Derived only: date of the rate (YYYY-MM-DD). */
  rateDate?: string;
}

/** `GET /admin/billing/catalog-prices/preview`: what an EUR amount costs in other currencies. */
export class CatalogPricePreviewQueryDto {
  /** Catalog items only: project and employee rates are not previewed here (employee rates are admin-only). */
  @IsIn(CATALOG_PRICE_PREVIEW_TARGET_TYPES)
  targetType!: CatalogPriceTargetType;

  /** Item whose explicit prices win (omit for items not saved yet). */
  @IsOptional()
  @IsUUID('4')
  targetId?: string;

  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  eurAmount!: number;

  /** Comma-separated codes in addition to the currencies in use (tenant default and customer currencies). */
  @IsOptional()
  @Transform(({ value }) =>
    (Array.isArray(value) ? value : String(value ?? '').split(','))
      .map((code: unknown) => String(code).trim().toUpperCase())
      .filter((code: string) => code !== ''),
  )
  @IsKnownCurrency({ each: true })
  currencies?: string[];
}

export interface CatalogPricePreviewResponseDto {
  /** The EUR amount the preview is based on. */
  eurAmount: number;
  /** Requested and in-use currencies (never EUR), sorted by code. */
  items: CatalogCurrencyPriceDto[];
}
