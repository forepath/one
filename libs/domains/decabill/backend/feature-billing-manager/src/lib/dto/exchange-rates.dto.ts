import { IsKnownCurrency } from '@forepath/shared/backend/util-currency-input';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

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

/** Currency used by documents of the request tenant (or its functional currency) with its current rate. */
export interface ExchangeRateCurrencyStatusDto {
  currency: string;
  /** Number of documents (invoices, supplier invoices, offers, projects) of the tenant in this currency. */
  documentCount: number;
  /** Latest rate (units per 1 EUR) of at most 14 days before today, `null` when there is none. */
  rate: number | null;
  rateDate: string | null;
  source: 'ecb' | 'manual' | null;
  hasCurrentRate: boolean;
}

export interface ExchangeRatesOverviewDto {
  /** Functional currency of the request tenant. */
  functionalCurrency: string;
  /** Currencies other than EUR used by documents of the tenant, plus a non-EUR functional currency. */
  currencies: ExchangeRateCurrencyStatusDto[];
  /** Currencies of `currencies` without a current rate. */
  missingCurrencies: string[];
  /** Date of the latest stored ECB rate (installation-wide), `null` when none was fetched yet. */
  latestEcbRateDate: string | null;
  /** Whether the request tenant may set manual rates and fetch ECB rates (rates are installation-wide). */
  canEdit: boolean;
}
