import { IsKnownCurrency } from '@forepath/shared/backend/util-currency-input';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Filters and paging of the exchange rate list (`GET /admin/billing/exchange-rates`). */
export class ExchangeRatesQueryDto {
  @IsOptional()
  @IsKnownCurrency()
  currency?: string;

  @IsOptional()
  @Matches(ISO_DATE)
  from?: string;

  @IsOptional()
  @Matches(ISO_DATE)
  to?: string;

  /** Free text: currency code, source (`ecb` / `manual`) or date (`2026-12`, `2026-12-03`). */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  /**
   * Further currency codes the search also matches (comma separated), e.g. the codes whose localized name contains the
   * search term in the console ("dollar" → USD, AUD, CAD …). Unknown codes are rejected.
   */
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string'
      ? value
          .split(',')
          .map((code) => code.trim().toUpperCase())
          .filter(Boolean)
      : value,
  )
  @IsArray()
  @ArrayMaxSize(60)
  @IsKnownCurrency({ each: true })
  searchCodes?: string[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}

/** Units of `currency` per 1 EUR on a day. */
export class SetExchangeRateDto {
  @IsKnownCurrency()
  currency!: string;

  @Matches(ISO_DATE)
  rateDate!: string;

  @IsNumber()
  @IsPositive()
  rate!: number;
}
