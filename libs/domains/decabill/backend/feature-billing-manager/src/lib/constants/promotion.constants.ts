export enum PromotionAdvantageType {
  FIXED_AMOUNT_NET = 'fixed_amount_net',
  FREE_DAYS = 'free_days',
  FREE_BILLING_PERIODS = 'free_billing_periods',
  /** Percent off the charge: per billing period on subscriptions (N periods or lifetime), once on article orders. */
  PERCENTAGE = 'percentage',
}

/** Advantage types a promotion may carry for shop articles (free days / periods only make sense for plans). */
export const ARTICLE_PROMOTION_ADVANTAGE_TYPES: readonly PromotionAdvantageType[] = [
  PromotionAdvantageType.FIXED_AMOUNT_NET,
  PromotionAdvantageType.PERCENTAGE,
];

/** Which plans or shop articles a promotion applies to. */
export enum PromotionProductScope {
  ALL = 'all',
  SELECTED = 'selected',
  NONE = 'none',
}

export enum PromotionSubscriptionEligibility {
  NEW = 'new',
  EXISTING = 'existing',
  BOTH = 'both',
}

export enum PromotionRedemptionContext {
  NEW = 'new',
  EXISTING = 'existing',
}

export enum PromotionRedemptionStatus {
  ACTIVE = 'active',
  EXHAUSTED = 'exhausted',
  EXPIRED = 'expired',
  CANCELLED = 'cancelled',
}

export interface FixedAmountAdvantageConfig {
  amountNet: number;
}

export interface FreeDaysAdvantageConfig {
  days: number;
}

export interface FreeBillingPeriodsAdvantageConfig {
  periods: number;
}

export interface PercentageAdvantageConfig {
  /** Percent off the eligible net amount (greater than 0, at most 100). */
  percent: number;
  /** Subscriptions: number of billing periods the discount applies to; `null` = the whole subscription lifetime. */
  billingPeriods?: number | null;
  /** Optional cap of the discount per invoice (net, EUR; other currencies derived at the ECB rate). */
  maxDiscountNet?: number | null;
}

export type PromotionAdvantageConfig =
  | FixedAmountAdvantageConfig
  | FreeDaysAdvantageConfig
  | FreeBillingPeriodsAdvantageConfig
  | PercentageAdvantageConfig;

export const PROMOTION_INVALID_CODE_MESSAGE = 'Invalid or expired promotion code';
