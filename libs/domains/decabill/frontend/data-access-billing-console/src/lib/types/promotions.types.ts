import type { ListParams } from './billing.types';
import type { CatalogCurrencyPrice, CatalogPrice } from './catalog-prices.types';

export type PromotionAdvantageType = 'fixed_amount_net' | 'free_days' | 'free_billing_periods' | 'percentage';
/** Which plans or shop articles a promotion applies to. */
export type PromotionProductScope = 'all' | 'selected' | 'none';
export type PromotionRedemptionContext = 'new' | 'existing';
export type PromotionRedemptionStatus = 'active' | 'exhausted' | 'expired' | 'cancelled';
export type PromotionSubscriptionEligibility = 'new' | 'existing' | 'both';

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface PromotionValidationResponse {
  valid: boolean;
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

export interface ValidatePromotionRequest {
  code: string;
  redemptionContext: PromotionRedemptionContext;
  subscriptionId?: string;
  planId?: string;
}

export interface RedeemPromotionRequest {
  code: string;
  redemptionContext: PromotionRedemptionContext;
  subscriptionId: string;
  benefitStartsAt?: string;
  /** Currency of the validation response; the API rejects it when the subscription bills in another currency. */
  currency?: string;
}

export interface PromotionRedemptionResponse {
  id: string;
  code: string;
  promotionName: string;
  /** Subscription redemptions (`null` for article orders). */
  subscriptionId: string | null;
  subscriptionNumber?: string;
  planName?: string;
  /** Article order redemptions (one-time discount on the order's invoice). */
  articleOrderId?: string | null;
  articleOrderNumber?: string;
  articleIds?: string[] | null;
  redemptionContext: PromotionRedemptionContext;
  status: PromotionRedemptionStatus;
  redeemedAt: string;
  advantageType: PromotionAdvantageType;
  advantageSummary: string;
  /** Structured advantage (fixed amount + currency, free days, periods or percent); newer API versions only. */
  amountNet?: number;
  currency?: string;
  days?: number;
  periods?: number;
  percent?: number;
  validFrom: string;
  validTo?: string;
  remainingMonetaryNet?: number;
  remainingPeriods?: number;
}

export interface ApplicablePlanSummary {
  id: string;
  name: string;
  serviceTypeName: string;
}

export interface ApplicableArticleSummary {
  id: string;
  articleNumber: string;
  name: string;
}

export interface AdminPromotionResponse {
  id: string;
  code: string;
  name: string;
  description?: string;
  redeemableFrom: string;
  redeemableTo: string;
  maxTotalRedemptions?: number;
  maxPerUserRedemptions: number;
  isActive: boolean;
  advantageType: PromotionAdvantageType;
  advantageConfig: Record<string, unknown>;
  /** Older API versions omit the scopes (plan list = selected, none = all; no articles). */
  planScope?: PromotionProductScope;
  applicablePlanIds?: string[] | null;
  applicablePlans: ApplicablePlanSummary[];
  articleScope?: PromotionProductScope;
  applicableArticleIds?: string[] | null;
  applicableArticles?: ApplicableArticleSummary[];
  subscriptionEligibility: PromotionSubscriptionEligibility;
  redemptionCount: number;
  createdAt: string;
  updatedAt: string;
  /** Fixed-amount promotions: explicit amounts in currencies other than EUR. */
  prices?: CatalogPrice[];
  /** Fixed-amount promotions: effective amount per relevant currency (explicit or derived; null without rate). */
  currencyPrices?: CatalogCurrencyPrice[];
}

export interface CreateAdminPromotionDto {
  code: string;
  name: string;
  description?: string;
  redeemableFrom: string;
  redeemableTo: string;
  maxTotalRedemptions?: number;
  maxPerUserRedemptions: number;
  isActive: boolean;
  advantageType: PromotionAdvantageType;
  advantageConfig: Record<string, unknown>;
  planScope?: PromotionProductScope;
  applicablePlanIds?: string[];
  /** Fixed-amount and percentage promotions only (default none). */
  articleScope?: PromotionProductScope;
  applicableArticleIds?: string[];
  subscriptionEligibility: PromotionSubscriptionEligibility;
  /** Fixed-amount promotions only: explicit amounts in other currencies (replaces all when sent). */
  prices?: CatalogPrice[];
}

export type UpdateAdminPromotionDto = CreateAdminPromotionDto;

export type PaginatedPromotionRedemptionsResponse = PaginatedResponse<PromotionRedemptionResponse>;
export type PaginatedAdminPromotionsResponse = PaginatedResponse<AdminPromotionResponse>;

export type { ListParams };
