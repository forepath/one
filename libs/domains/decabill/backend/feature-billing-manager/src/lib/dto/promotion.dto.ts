import { type CatalogCurrencyPriceDto, type CatalogPriceDto } from '@decabill/tax-currency-api';
import type { TaxCategory } from '@decabill/tax-currency-api';
import { CatalogPriceInputDto } from '@forepath/shared/backend/util-currency-input';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';

import {
  PromotionAdvantageType,
  PromotionProductScope,
  PromotionRedemptionContext,
  PromotionRedemptionStatus,
  PromotionSubscriptionEligibility,
  type PromotionAdvantageConfig,
} from '../constants/promotion.constants';

export class PromotionValidationResponseDto {
  valid!: boolean;
  message?: string;
  code?: string;
  promotionName?: string;
  subscriptionEligibility?: PromotionSubscriptionEligibility;
  advantageType?: PromotionAdvantageType;
  advantageSummary?: string;
  amountNet?: number;
  currency?: string;
  days?: number;
  /** Free billing periods, or the billing periods of a percentage discount (absent: whole subscription). */
  periods?: number;
  /** Percentage promotions: percent off. */
  percent?: number;
  /** Percentage promotions: cap of the discount per invoice (net, in `currency`). */
  maxDiscountNet?: number;
  benefitStartsAt?: string;
  benefitEndsAt?: string;
  chargePeriodStart?: string;
  chargePeriodEnd?: string;
  applicablePlanIds?: string[] | null;
  planScope?: PromotionProductScope;
}

export class ValidatePromotionDto {
  code!: string;
  redemptionContext!: PromotionRedemptionContext;
  subscriptionId?: string;
  planId?: string;
}

export class RedeemPromotionDto {
  code!: string;
  redemptionContext!: PromotionRedemptionContext;
  subscriptionId!: string;
  benefitStartsAt?: string;
  /** Currency the code was validated in (see `PromotionValidationResponseDto.currency`); must match the subscription. */
  currency?: string;
}

export class PromotionRedemptionResponseDto {
  id!: string;
  code!: string;
  promotionName!: string;
  /** Set for subscription redemptions (`null` for article orders). */
  subscriptionId!: string | null;
  subscriptionNumber?: string;
  planName?: string;
  /** Set for article order redemptions (`null` for subscriptions). */
  articleOrderId?: string | null;
  articleOrderNumber?: string;
  /** Article order redemptions: the articles the discount covers. */
  articleIds?: string[] | null;
  redemptionContext!: PromotionRedemptionContext;
  status!: PromotionRedemptionStatus;
  redeemedAt!: string;
  advantageType!: PromotionAdvantageType;
  advantageSummary!: string;
  /** Structured advantage (additive): fixed amount (net) + currency, free days, free billing periods or percent. */
  amountNet?: number;
  currency?: string;
  days?: number;
  periods?: number;
  percent?: number;
  validFrom!: string;
  validTo?: string;
  remainingMonetaryNet?: number;
  remainingPeriods?: number;
}

export class PaginatedPromotionRedemptionsResponseDto {
  items!: PromotionRedemptionResponseDto[];
  total!: number;
  limit!: number;
  offset!: number;
}

export class ApplicablePlanSummaryDto {
  id!: string;
  name!: string;
  serviceTypeName!: string;
}

export class ApplicableArticleSummaryDto {
  id!: string;
  articleNumber!: string;
  name!: string;
}

export class AdminPromotionResponseDto {
  id!: string;
  code!: string;
  name!: string;
  description?: string;
  redeemableFrom!: string;
  redeemableTo!: string;
  maxTotalRedemptions?: number;
  maxPerUserRedemptions!: number;
  isActive!: boolean;
  advantageType!: PromotionAdvantageType;
  advantageConfig!: PromotionAdvantageConfig;
  planScope!: PromotionProductScope;
  applicablePlanIds?: string[] | null;
  applicablePlans!: ApplicablePlanSummaryDto[];
  articleScope!: PromotionProductScope;
  applicableArticleIds?: string[] | null;
  applicableArticles!: ApplicableArticleSummaryDto[];
  subscriptionEligibility!: PromotionSubscriptionEligibility;
  redemptionCount!: number;
  createdAt!: string;
  updatedAt!: string;
  /** Fixed-amount promotions: explicit amounts (net) in currencies other than EUR (EUR: `advantageConfig.amountNet`). */
  prices!: CatalogPriceDto[];
  /** Fixed-amount promotions: effective amount per relevant currency (explicit or derived, `null` without rate). */
  currencyPrices!: CatalogCurrencyPriceDto[];
}

export class PaginatedAdminPromotionsResponseDto {
  items!: AdminPromotionResponseDto[];
  total!: number;
  limit!: number;
  offset!: number;
}

export class CreateAdminPromotionDto {
  @IsString()
  @IsNotEmpty()
  code!: string;

  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsString()
  @IsNotEmpty()
  redeemableFrom!: string;

  @IsString()
  @IsNotEmpty()
  redeemableTo!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxTotalRedemptions?: number;

  @IsInt()
  @Min(1)
  maxPerUserRedemptions!: number;

  @IsBoolean()
  isActive!: boolean;

  @IsEnum(PromotionAdvantageType)
  advantageType!: PromotionAdvantageType;

  @IsObject()
  advantageConfig!: PromotionAdvantageConfig;

  /** Which plans the code applies to. Omitted: inferred from `applicablePlanIds` (none or empty: all, else selected). */
  @IsOptional()
  @IsEnum(PromotionProductScope)
  planScope?: PromotionProductScope;

  @IsOptional()
  @IsUUID('4', { each: true })
  applicablePlanIds?: string[];

  /** Which shop articles the code applies to (default none). Fixed-amount and percentage promotions only. */
  @IsOptional()
  @IsEnum(PromotionProductScope)
  articleScope?: PromotionProductScope;

  /** Article scope `selected`: the inventory articles the code applies to. */
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  applicableArticleIds?: string[];

  @IsEnum(PromotionSubscriptionEligibility)
  subscriptionEligibility!: PromotionSubscriptionEligibility;

  /**
   * Fixed-amount promotions only: explicit amounts (net) in currencies other than EUR; replaces all of them when
   * sent. Currencies without one are derived from `advantageConfig.amountNet` at the ECB rate of the day.
   */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CatalogPriceInputDto)
  prices?: CatalogPriceInputDto[];
}

export class UpdateAdminPromotionDto extends CreateAdminPromotionDto {}

export class InvoicePromotionApplicationDraft {
  redemptionId!: string;
  amountAppliedNet!: number;
  periodsConsumed!: number;
  previousCoveredUntil?: Date | null;
  description!: string;
  taxCategory?: TaxCategory;
}
