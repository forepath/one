import {
  CATALOG_PRICE_PREVIEW_TARGET_TYPES,
  type CatalogCurrencyPriceDto,
  type CatalogPriceTargetType,
} from '@decabill/tax-currency-api';
import { IsKnownCurrency } from '@forepath/shared/backend/util-currency-input';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsNumber, IsOptional, IsUUID, Min } from 'class-validator';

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
