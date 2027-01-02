import { type CatalogPriceDto } from '@decabill/tax-currency-api';
import { CatalogPriceInputDto } from '@forepath/shared/backend/util-currency-input';
import { IsKnownCurrency } from '@forepath/shared/backend/util-currency-input';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

import {
  SHIPPING_MAX_RATES_PER_ZONE,
  type ShippingQuoteStatus,
  type ShippingUnavailableReason,
} from '../constants/shipping.constants';

const upperTrim = ({ value }: { value: unknown }) =>
  Array.isArray(value) ? value.map((entry) => (typeof entry === 'string' ? entry.trim().toUpperCase() : entry)) : value;

/** One weight bracket of a zone (`id` keeps an existing rate and its currency prices). */
export class ShippingRateInputDto {
  @IsOptional()
  @IsUUID('4')
  id?: string;

  /** Up to this total weight (kg); empty: any weight (the last bracket). */
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false, maxDecimalPlaces: 3 })
  @Min(0.001)
  @Max(1_000_000)
  maxWeightKg?: number | null;

  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false, maxDecimalPlaces: 4 })
  @Min(0)
  @Max(1_000_000)
  priceNet!: number;

  /** Explicit prices in other currencies (the zone currency is the base); sent: replaces them. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => CatalogPriceInputDto)
  prices?: CatalogPriceInputDto[];
}

/** Create or replace a shipping zone with its rates (PUT sends the whole zone). */
export class ShippingZoneInputDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(250)
  @Transform(upperTrim)
  @Matches(/^[A-Z]{2}$/, { each: true, message: 'countries must be ISO 3166-1 alpha-2 codes' })
  countries!: string[];

  @IsKnownCurrency()
  currency!: string;

  /** Net goods value from which shipping is free (zone currency); empty: never free. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false, maxDecimalPlaces: 4 })
  @Min(0)
  @Max(100_000_000)
  freeFromNet?: number | null;

  /**
   * Fixed thresholds in other currencies (the zone currency is the base; EUR allowed when it is another). Sent:
   * replaces them; omitted: kept. Without a threshold they are removed. Other currencies use the ECB rate.
   */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => CatalogPriceInputDto)
  freeFromPrices?: CatalogPriceInputDto[];

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000)
  position?: number;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(SHIPPING_MAX_RATES_PER_ZONE)
  @ValidateNested({ each: true })
  @Type(() => ShippingRateInputDto)
  rates!: ShippingRateInputDto[];
}

export interface ShippingRateDto {
  id: string;
  maxWeightKg: number | null;
  priceNet: number;
  prices: CatalogPriceDto[];
}

export interface ShippingZoneDto {
  id: string;
  name: string;
  countries: string[];
  currency: string;
  freeFromNet: number | null;
  /** Fixed thresholds in other currencies. */
  freeFromPrices: CatalogPriceDto[];
  isActive: boolean;
  position: number;
  rates: ShippingRateDto[];
  createdAt: Date;
  updatedAt: Date;
}

/** Shipping charge of one checkout component (cart, preview); amounts in the order currency. */
export interface ShippingQuoteDto {
  status: ShippingQuoteStatus;
  net: number;
  zoneName: string | null;
  /** Set for `unavailable`. */
  reason?: ShippingUnavailableReason;
  /** Customer-safe explanation for `unavailable`. */
  message?: string;
}

/** Shipping preview of the order flow: an article (with the cart's goods) or a plan, for the calling customer. */
export class ShippingPreviewQueryDto {
  @IsOptional()
  @IsUUID('4')
  articleId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false, maxDecimalPlaces: 3 })
  @Min(0)
  @Max(10_000)
  quantity?: number;

  @IsOptional()
  @IsUUID('4')
  planId?: string;
}

/**
 * Shipping shown before ordering (customer currency, delivery address of the cart, else the default address):
 * `no_address` without an address; otherwise the quote statuses. `freeFromNet` and `fromNet` describe the zone (free
 * from, cheapest rate); `missingForFreeNet` is what the goods still lack for free shipping.
 */
export interface ShippingPreviewDto {
  status: ShippingQuoteStatus | 'no_address';
  net: number;
  currency: string;
  country: string | null;
  zoneName: string | null;
  freeFromNet: number | null;
  fromNet: number | null;
  missingForFreeNet: number | null;
  /** Articles: the quote covers the goods already in the cart too (they ship as one order). */
  includesCart: boolean;
  reason?: ShippingUnavailableReason;
  message?: string;
}
