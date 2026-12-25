import { currencyMinorUnits, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { BadRequestException } from '@nestjs/common';

import {
  PromotionAdvantageType,
  PromotionProductScope,
  type FixedAmountAdvantageConfig,
  type FreeBillingPeriodsAdvantageConfig,
  type FreeDaysAdvantageConfig,
  type PercentageAdvantageConfig,
  type PromotionAdvantageConfig,
} from '../constants/promotion.constants';
import type { PromotionRedemptionEntity } from '../entities/promotion-redemption.entity';
import type { PromotionEntity } from '../entities/promotion.entity';

export function normalizePromotionCode(code: string): string {
  return code.trim().toUpperCase();
}

/** Maximum time between validate preview and redeem that preserves the validated benefit start. */
export const PROMOTION_VALIDATION_REDEEM_MAX_DRIFT_MS = 30 * 60 * 1000;

export function resolveValidatedBenefitStart(validatedBenefitStartsAt?: string, now: Date = new Date()): Date {
  if (!validatedBenefitStartsAt) {
    return now;
  }

  const parsed = new Date(validatedBenefitStartsAt);

  if (Number.isNaN(parsed.getTime())) {
    return now;
  }

  const driftMs = Math.abs(now.getTime() - parsed.getTime());

  if (driftMs > PROMOTION_VALIDATION_REDEEM_MAX_DRIFT_MS) {
    return now;
  }

  return parsed;
}

/**
 * Whether the promotion applies to a plan: scope `all` → every plan, `none` → no plan, `selected` → the listed plans.
 * Rows without a plan scope (older data, partial test objects) keep the old rule: no list = all plans.
 */
export function isPlanEligible(
  promotion: Pick<PromotionEntity, 'planScope' | 'applicablePlanIds'>,
  planId: string,
): boolean {
  const applicable = promotion.applicablePlanIds;

  switch (promotion.planScope) {
    case PromotionProductScope.ALL:
      return true;
    case PromotionProductScope.NONE:
      return false;
    case PromotionProductScope.SELECTED:
      return !!applicable && applicable.includes(planId);
    default:
      return !applicable || applicable.length === 0 || applicable.includes(planId);
  }
}

/** Plan scope of a promotion; rows without one (older data) follow the plan list: none or empty = all plans. */
export function resolvePlanScope(
  promotion: Pick<PromotionEntity, 'planScope' | 'applicablePlanIds'>,
): PromotionProductScope {
  if (promotion.planScope) {
    return promotion.planScope;
  }

  return promotion.applicablePlanIds && promotion.applicablePlanIds.length > 0
    ? PromotionProductScope.SELECTED
    : PromotionProductScope.ALL;
}

/**
 * Whether the promotion applies to a shop article: scope `all` → every article, `selected` → the listed articles,
 * `none` or missing → no article (existing codes never start to apply to articles).
 */
export function isArticleEligible(
  promotion: Pick<PromotionEntity, 'articleScope' | 'applicableArticleIds' | 'advantageType'>,
  articleId: string,
): boolean {
  if (
    promotion.advantageType !== PromotionAdvantageType.FIXED_AMOUNT_NET &&
    promotion.advantageType !== PromotionAdvantageType.PERCENTAGE
  ) {
    return false;
  }

  switch (promotion.articleScope) {
    case PromotionProductScope.ALL:
      return true;
    case PromotionProductScope.SELECTED:
      return !!promotion.applicableArticleIds && promotion.applicableArticleIds.includes(articleId);
    default:
      return false;
  }
}

/** Percentage config with numbers (jsonb may hold strings from older form submits). */
export function percentageConfig(promotion: Pick<PromotionEntity, 'advantageConfig'>): {
  percent: number;
  billingPeriods: number | null;
  maxDiscountNet: number | null;
} {
  const config = promotion.advantageConfig as PercentageAdvantageConfig;
  const periods = config.billingPeriods == null ? null : Number(config.billingPeriods);
  const cap = config.maxDiscountNet == null ? null : Number(config.maxDiscountNet);

  return {
    percent: Number(config.percent ?? 0),
    billingPeriods: periods != null && Number.isFinite(periods) && periods > 0 ? periods : null,
    maxDiscountNet: cap != null && Number.isFinite(cap) && cap > 0 ? cap : null,
  };
}

/**
 * Plain-text summary of the advantage. `amountNet` is the fixed amount in `currency` (default: the EUR amount of the
 * promotion; pass the amount in the customer currency for other currencies).
 */
export function buildAdvantageSummary(promotion: PromotionEntity, currency = 'EUR', amountNet?: number): string {
  const config = promotion.advantageConfig;

  switch (promotion.advantageType) {
    case PromotionAdvantageType.FIXED_AMOUNT_NET: {
      const amount = Number(amountNet ?? (config as FixedAmountAdvantageConfig).amountNet);

      return `${amount.toFixed(2)} ${currency} credit`;
    }

    case PromotionAdvantageType.FREE_DAYS: {
      const days = (config as FreeDaysAdvantageConfig).days;

      return days === 1 ? '1 day free' : `${days} days free`;
    }

    case PromotionAdvantageType.FREE_BILLING_PERIODS: {
      const periods = (config as FreeBillingPeriodsAdvantageConfig).periods;

      return periods === 1 ? '1 billing period free' : `${periods} billing periods free`;
    }

    case PromotionAdvantageType.PERCENTAGE: {
      const { percent, billingPeriods } = percentageConfig(promotion);
      const base = `${formatPercent(percent)}% off`;

      if (billingPeriods == null) {
        return base;
      }

      return billingPeriods === 1 ? `${base} for 1 billing period` : `${base} for ${billingPeriods} billing periods`;
    }

    default:
      return 'Promotion benefit';
  }
}

/**
 * Structured advantage values (DB-03 / DB-27): the numbers behind `buildAdvantageSummary`, so clients format money
 * and plurals in their own locale. Only the fields of the promotion's advantage type are set.
 */
export function buildAdvantageAmounts(
  promotion: PromotionEntity,
  currency = 'EUR',
  amountNet?: number,
): { amountNet?: number; currency?: string; days?: number; periods?: number; percent?: number } {
  const config = promotion.advantageConfig;

  switch (promotion.advantageType) {
    case PromotionAdvantageType.FIXED_AMOUNT_NET:
      return { amountNet: Number(amountNet ?? (config as FixedAmountAdvantageConfig).amountNet), currency };
    case PromotionAdvantageType.FREE_DAYS:
      return { days: Number((config as FreeDaysAdvantageConfig).days) };
    case PromotionAdvantageType.FREE_BILLING_PERIODS:
      return { periods: Number((config as FreeBillingPeriodsAdvantageConfig).periods) };

    case PromotionAdvantageType.PERCENTAGE: {
      const { percent, billingPeriods } = percentageConfig(promotion);

      return billingPeriods == null ? { percent } : { percent, periods: billingPeriods };
    }

    default:
      return {};
  }
}

/**
 * Benefit of a redemption starting at `now`. `fixedAmountNet` is the fixed amount in the redemption currency (default:
 * the EUR amount of the promotion).
 */
export function computeBenefitWindow(
  promotion: PromotionEntity,
  now: Date = new Date(),
  fixedAmountNet?: number,
): { benefitStartsAt: Date; benefitEndsAt?: Date; remainingAmountNet?: number; remainingBillingPeriods?: number } {
  switch (promotion.advantageType) {
    case PromotionAdvantageType.FIXED_AMOUNT_NET: {
      const amount = fixedAmountNet ?? (promotion.advantageConfig as FixedAmountAdvantageConfig).amountNet;

      return { benefitStartsAt: now, remainingAmountNet: amount };
    }

    case PromotionAdvantageType.FREE_DAYS: {
      const days = (promotion.advantageConfig as FreeDaysAdvantageConfig).days;
      const benefitEndsAt = new Date(now);

      benefitEndsAt.setDate(benefitEndsAt.getDate() + days);

      return { benefitStartsAt: now, benefitEndsAt };
    }

    case PromotionAdvantageType.FREE_BILLING_PERIODS: {
      const periods = (promotion.advantageConfig as FreeBillingPeriodsAdvantageConfig).periods;

      return { benefitStartsAt: now, remainingBillingPeriods: periods };
    }

    case PromotionAdvantageType.PERCENTAGE: {
      // Lifetime discounts carry no period counter (`remainingBillingPeriods` stays empty).
      const { billingPeriods } = percentageConfig(promotion);

      return billingPeriods == null
        ? { benefitStartsAt: now }
        : { benefitStartsAt: now, remainingBillingPeriods: billingPeriods };
    }

    default:
      return { benefitStartsAt: now };
  }
}

/**
 * Validates and normalizes advantage config in place.
 * Coerces string values from HTML number inputs (`fpc-form-control` emits strings).
 */
export function validateAdvantageConfig(type: PromotionAdvantageType, config: PromotionAdvantageConfig): void {
  switch (type) {
    case PromotionAdvantageType.FIXED_AMOUNT_NET: {
      const amount = Number((config as FixedAmountAdvantageConfig).amountNet);

      if (!Number.isFinite(amount) || amount <= 0) {
        throw new BadRequestException('Fixed amount must be greater than zero');
      }

      (config as FixedAmountAdvantageConfig).amountNet = amount;

      return;
    }

    case PromotionAdvantageType.FREE_DAYS: {
      const days = Number((config as FreeDaysAdvantageConfig).days);

      if (!Number.isInteger(days) || days <= 0) {
        throw new BadRequestException('Free days must be a positive integer');
      }

      (config as FreeDaysAdvantageConfig).days = days;

      return;
    }

    case PromotionAdvantageType.FREE_BILLING_PERIODS: {
      const periods = Number((config as FreeBillingPeriodsAdvantageConfig).periods);

      if (!Number.isInteger(periods) || periods <= 0) {
        throw new BadRequestException('Free billing periods must be a positive integer');
      }

      (config as FreeBillingPeriodsAdvantageConfig).periods = periods;

      return;
    }

    case PromotionAdvantageType.PERCENTAGE: {
      const percentage = config as PercentageAdvantageConfig;
      const percent = Number(percentage.percent);

      if (!Number.isFinite(percent) || percent <= 0 || percent > 100) {
        throw new BadRequestException('Percent must be greater than zero and at most 100');
      }

      const rawPeriods = percentage.billingPeriods as unknown;
      const periods = isEmptyInput(rawPeriods) ? null : Number(rawPeriods);

      if (periods !== null && (!Number.isInteger(periods) || periods <= 0)) {
        throw new BadRequestException('Billing periods must be a positive integer (empty: whole subscription)');
      }

      const rawCap = percentage.maxDiscountNet as unknown;
      const cap = isEmptyInput(rawCap) ? null : Number(rawCap);

      if (cap !== null && (!Number.isFinite(cap) || cap <= 0)) {
        throw new BadRequestException('Maximum discount per invoice must be greater than zero');
      }

      percentage.percent = percent;
      percentage.billingPeriods = periods;
      percentage.maxDiscountNet = cap;

      return;
    }

    default:
      throw new BadRequestException('Unsupported advantage type');
  }
}

/** Display values of a redemption; `currency` defaults to the redemption's own currency (EUR for old rows). */
export function buildActivePromotionDisplay(
  redemption: PromotionRedemptionEntity,
  currency = redemption.currency || 'EUR',
  amountNet?: number,
) {
  const promotion = redemption.promotion;

  return {
    validFrom: redemption.benefitStartsAt,
    validTo: redemption.benefitEndsAt,
    remainingMonetaryNet: redemption.remainingAmountNet != null ? Number(redemption.remainingAmountNet) : undefined,
    remainingPeriods: redemption.remainingBillingPeriods ?? undefined,
    advantageLabel: promotion ? buildAdvantageSummary(promotion, currency, amountNet) : redemption.codeSnapshot,
  };
}

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function calculatePromotionOverlapDiscount(
  chargeNet: number,
  chargePeriodStart: Date,
  chargePeriodEnd: Date,
  benefitStart: Date,
  benefitEnd: Date,
): number {
  const periodMs = chargePeriodEnd.getTime() - chargePeriodStart.getTime();

  if (periodMs <= 0 || chargeNet <= 0) {
    return 0;
  }

  const overlapStart = Math.max(chargePeriodStart.getTime(), benefitStart.getTime());
  const overlapEnd = Math.min(chargePeriodEnd.getTime(), benefitEnd.getTime());
  const overlapMs = Math.max(0, overlapEnd - overlapStart);

  return roundMoney(chargeNet * (overlapMs / periodMs));
}

function isEmptyInput(value: unknown): boolean {
  return value === null || value === undefined || (typeof value === 'string' && value.trim() === '');
}

/** Percent without trailing zeros (15, 12.5). */
function formatPercent(percent: number): string {
  return String(Math.round(percent * 100) / 100);
}

/**
 * Cart preview: estimated discount per line of an article order for one promotion (key → discount, net, rounded to
 * cents, never more than the line). Fixed amounts are one credit for the whole group (one redemption per article
 * order), split proportionally across the lines and capped at their sum; percentages take the percent of each line,
 * the total capped by `maxDiscountNet` (proportional reduction). Other advantage types do not apply to articles.
 *
 * @param opts.fixedAmountNet fixed amount in the order currency (default: the EUR amount of the promotion).
 * @param opts.maxDiscountNet percentage cap in the order currency (default: none).
 * @param opts.currency currency of the lines: discounts are whole minor units of it (default: EUR, cents).
 */
export function estimateArticleDiscounts(
  promotion: Pick<PromotionEntity, 'advantageType' | 'advantageConfig'>,
  lines: Array<{ key: string; net: number }>,
  opts: { fixedAmountNet?: number; maxDiscountNet?: number | null; currency?: string } = {},
): Map<string, number> {
  const result = new Map<string, number>(lines.map((line) => [line.key, 0]));
  const positive = lines.filter((line) => Number(line.net) > 0);
  const totalNet = positive.reduce((sum, line) => sum + Number(line.net), 0);

  if (positive.length === 0 || totalNet <= 0) {
    return result;
  }

  let raw: Array<{ key: string; net: number; discount: number }>;

  if (promotion.advantageType === PromotionAdvantageType.FIXED_AMOUNT_NET) {
    const amount = Number(opts.fixedAmountNet ?? (promotion.advantageConfig as FixedAmountAdvantageConfig).amountNet);
    const total = Math.min(Math.max(0, Number.isFinite(amount) ? amount : 0), totalNet);

    raw = positive.map((line) => ({ key: line.key, net: Number(line.net), discount: (total * line.net) / totalNet }));
  } else if (promotion.advantageType === PromotionAdvantageType.PERCENTAGE) {
    const { percent } = percentageConfig(promotion);
    const cap = opts.maxDiscountNet != null && opts.maxDiscountNet > 0 ? Number(opts.maxDiscountNet) : null;
    const uncapped = positive.map((line) => ({
      key: line.key,
      net: Number(line.net),
      discount: (Number(line.net) * percent) / 100,
    }));
    const sum = uncapped.reduce((total, line) => total + line.discount, 0);
    const factor = cap != null && sum > cap ? cap / sum : 1;

    raw = uncapped.map((line) => ({ ...line, discount: line.discount * factor }));
  } else {
    return result;
  }

  for (const [key, discount] of allocateMinorUnits(raw, 10 ** currencyMinorUnits(normalizeCurrency(opts.currency)))) {
    result.set(key, discount);
  }

  return result;
}

/**
 * Cart preview: estimated discount of a promotion on the first billing period of a new subscription (net, in the
 * period currency). Fixed: the amount up to the period price; percentage: the percent, capped; free billing periods:
 * the whole period; free days: the share of the period they cover (`periodDays`, default 30).
 */
export function estimatePlanFirstPeriodDiscount(
  promotion: Pick<PromotionEntity, 'advantageType' | 'advantageConfig'>,
  opts: { periodNet: number; fixedAmountNet?: number; maxDiscountNet?: number | null; periodDays?: number },
): number {
  const periodNet = Math.max(0, Number(opts.periodNet) || 0);

  if (periodNet <= 0) {
    return 0;
  }

  switch (promotion.advantageType) {
    case PromotionAdvantageType.FIXED_AMOUNT_NET: {
      const amount = Number(
        opts.fixedAmountNet ?? (promotion.advantageConfig as FixedAmountAdvantageConfig).amountNet ?? 0,
      );

      return roundMoney(Math.min(Math.max(0, amount), periodNet));
    }

    case PromotionAdvantageType.PERCENTAGE: {
      const { percent } = percentageConfig(promotion);
      let discount = (periodNet * percent) / 100;

      if (opts.maxDiscountNet != null && opts.maxDiscountNet > 0) {
        discount = Math.min(discount, Number(opts.maxDiscountNet));
      }

      return roundMoney(Math.min(discount, periodNet));
    }

    case PromotionAdvantageType.FREE_BILLING_PERIODS:
      return roundMoney(periodNet);

    case PromotionAdvantageType.FREE_DAYS: {
      const days = Number((promotion.advantageConfig as FreeDaysAdvantageConfig).days ?? 0);
      const periodDays = opts.periodDays && opts.periodDays > 0 ? opts.periodDays : 30;

      return roundMoney(periodNet * Math.min(1, Math.max(0, days) / periodDays));
    }

    default:
      return 0;
  }
}

/**
 * Rounds per-line discounts to cents so that they add up to the rounded total (largest remainder), never more than a
 * line's net amount.
 */
function allocateMinorUnits(
  lines: Array<{ key: string; net: number; discount: number }>,
  factor: number,
): Map<string, number> {
  const totalCents = Math.round(lines.reduce((sum, line) => sum + line.discount, 0) * factor);
  const entries = lines.map((line) => {
    const exactCents = line.discount * factor;
    const maxCents = Math.floor(line.net * factor + 1e-6);
    const cents = Math.min(Math.floor(exactCents + 1e-9), maxCents);

    return { key: line.key, cents, maxCents, remainder: exactCents - Math.floor(exactCents + 1e-9) };
  });
  let missing = totalCents - entries.reduce((sum, entry) => sum + entry.cents, 0);

  for (const entry of [...entries].sort((a, b) => b.remainder - a.remainder)) {
    if (missing <= 0) {
      break;
    }

    if (entry.cents < entry.maxCents) {
      entry.cents += 1;
      missing -= 1;
    }
  }

  return new Map(entries.map((entry) => [entry.key, entry.cents / factor]));
}
