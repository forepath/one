import { BadRequestException } from '@nestjs/common';

import {
  PromotionAdvantageType,
  type FixedAmountAdvantageConfig,
  type FreeBillingPeriodsAdvantageConfig,
  type FreeDaysAdvantageConfig,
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

export function isPlanEligible(promotion: PromotionEntity, planId: string): boolean {
  const applicable = promotion.applicablePlanIds;

  if (!applicable || applicable.length === 0) {
    return true;
  }

  return applicable.includes(planId);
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
): { amountNet?: number; currency?: string; days?: number; periods?: number } {
  const config = promotion.advantageConfig;

  switch (promotion.advantageType) {
    case PromotionAdvantageType.FIXED_AMOUNT_NET:
      return { amountNet: Number(amountNet ?? (config as FixedAmountAdvantageConfig).amountNet), currency };
    case PromotionAdvantageType.FREE_DAYS:
      return { days: Number((config as FreeDaysAdvantageConfig).days) };
    case PromotionAdvantageType.FREE_BILLING_PERIODS:
      return { periods: Number((config as FreeBillingPeriodsAdvantageConfig).periods) };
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
