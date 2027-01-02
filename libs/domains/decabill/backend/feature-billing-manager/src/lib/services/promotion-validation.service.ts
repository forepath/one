import { AUDIT_LOGS, type AuditLogsApi } from '@decabill/platform-api';
import { SubscriptionStatus } from '@forepath/decabill/backend/util-contributor-host';
import { Inject, BadRequestException, Injectable, Logger } from '@nestjs/common';

import {
  PROMOTION_INVALID_CODE_MESSAGE,
  PromotionRedemptionContext,
  PromotionSubscriptionEligibility,
} from '../constants/promotion.constants';
import type { PromotionEntity } from '../entities/promotion.entity';
import { PROMOTION_PLANS, PROMOTION_SUBSCRIPTIONS } from '../promotions/constants/promotions.tokens';
import type { PromotionSubscriptionsApi } from '../promotions/types/promotion-subscriptions.types';
import type { PromotionPlansApi } from '../promotions/types/promotion-targets.types';
import { PromotionRedemptionsRepository } from '../repositories/promotion-redemptions.repository';
import { PromotionsRepository } from '../repositories/promotions.repository';
import { isArticleEligible, isPlanEligible, normalizePromotionCode } from '../utils/promotion-advantage.util';

export interface PromotionValidationInput {
  userId: string;
  code: string;
  redemptionContext: PromotionRedemptionContext;
  subscriptionId?: string;
  planId?: string;
}

/** A cart line a code may apply to: a new subscription of `planId` or a shop article `articleId`. */
export interface PromotionCartTarget {
  key: string;
  planId?: string;
  articleId?: string;
}

export interface PromotionCartValidationResult {
  promotion: PromotionEntity;
  /** Keys of the targets the code applies to (at least one). */
  eligibleKeys: string[];
  /** Redemptions the user has left (min of the total and per-user limits); `null` without any limit. */
  remainingRedemptions: number | null;
}

export interface ResolvedPromotionTarget {
  planId: string;
  subscriptionId?: string;
}

@Injectable()
export class PromotionValidationService {
  private readonly logger = new Logger(PromotionValidationService.name);

  constructor(
    private readonly promotionsRepository: PromotionsRepository,
    private readonly promotionRedemptionsRepository: PromotionRedemptionsRepository,
    @Inject(PROMOTION_SUBSCRIPTIONS) private readonly subscriptions: PromotionSubscriptionsApi,
    @Inject(PROMOTION_PLANS) private readonly plans: PromotionPlansApi,
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
  ) {}

  async resolvePromotion(code: string): Promise<PromotionEntity> {
    const promotion = await this.promotionsRepository.findByCode(normalizePromotionCode(code));

    if (!promotion) {
      throw new BadRequestException(PROMOTION_INVALID_CODE_MESSAGE);
    }

    return promotion;
  }

  async validatePromotion(
    input: PromotionValidationInput,
  ): Promise<{ promotion: PromotionEntity; target: ResolvedPromotionTarget }> {
    const promotion = await this.resolvePromotion(input.code);
    const target = await this.resolveTarget(input);
    const now = new Date();

    this.assertPromotionActive(promotion, now);
    this.assertSubscriptionEligibility(promotion, input.redemptionContext);
    this.assertPlanEligible(promotion, target.planId);

    if (input.subscriptionId) {
      await this.assertSubscriptionOwnership(input.userId, input.subscriptionId, input.redemptionContext);
    }

    await this.assertUsageLimits(promotion, input.userId);

    return { promotion, target };
  }

  /**
   * Validates a code against cart lines: active and redeemable now, usage limits not exhausted for the user, and at
   * least one eligible line. Plan lines are new subscriptions (codes for existing subscriptions only do not apply);
   * article lines need the article scope. Every failure is the same generic message (never revealing why).
   */
  async validateForCart(
    userId: string,
    code: string,
    targets: PromotionCartTarget[],
  ): Promise<PromotionCartValidationResult> {
    const promotion = await this.resolvePromotion(code);

    this.assertPromotionActive(promotion, new Date());

    // Cart lines are new orders: codes for existing subscriptions only apply to neither plans nor articles.
    const newOrdersAllowed = promotion.subscriptionEligibility !== PromotionSubscriptionEligibility.EXISTING;
    const planAllowed = newOrdersAllowed;
    const eligibleKeys = targets
      .filter((target) => {
        if (target.articleId) {
          return newOrdersAllowed && isArticleEligible(promotion, target.articleId);
        }

        if (target.planId) {
          return planAllowed && isPlanEligible(promotion, target.planId);
        }

        return false;
      })
      .map((target) => target.key);

    if (eligibleKeys.length === 0) {
      void this.auditLog.log({
        process: 'promotion.validate',
        level: 'warn',
        message: 'Promotion not eligible for any cart line',
        userId,
        context: { promotionId: promotion.id, reason: 'promotion.cart_not_eligible', targets: targets.length },
      });

      throw new BadRequestException(PROMOTION_INVALID_CODE_MESSAGE);
    }

    const remainingRedemptions = await this.remainingRedemptions(promotion, userId);

    if (remainingRedemptions !== null && remainingRedemptions <= 0) {
      throw new BadRequestException(PROMOTION_INVALID_CODE_MESSAGE);
    }

    return { promotion, eligibleKeys, remainingRedemptions };
  }

  /** Redemptions the user has left: min(total limit - total, per-user limit - user's); `null` without limits. */
  private async remainingRedemptions(promotion: PromotionEntity, userId: string): Promise<number | null> {
    let remaining: number | null = null;

    if (promotion.maxTotalRedemptions != null) {
      const total = await this.promotionRedemptionsRepository.countByPromotion(promotion.id);

      remaining = promotion.maxTotalRedemptions - total;
    }

    if (promotion.maxPerUserRedemptions != null) {
      const userCount = await this.promotionRedemptionsRepository.countByPromotionAndUser(promotion.id, userId);
      const userRemaining = promotion.maxPerUserRedemptions - userCount;

      remaining = remaining === null ? userRemaining : Math.min(remaining, userRemaining);
    }

    return remaining === null ? null : Math.max(0, remaining);
  }

  private async resolveTarget(input: PromotionValidationInput): Promise<ResolvedPromotionTarget> {
    if (input.redemptionContext === PromotionRedemptionContext.EXISTING) {
      if (!input.subscriptionId) {
        throw new BadRequestException(PROMOTION_INVALID_CODE_MESSAGE);
      }

      const subscription = await this.subscriptions.findByIdOrThrow(input.subscriptionId);

      if (subscription.userId !== input.userId) {
        await this.logRejection('promotion.subscription_not_owned', input);

        throw new BadRequestException(PROMOTION_INVALID_CODE_MESSAGE);
      }

      this.assertExistingSubscriptionStatus(subscription.status);

      return { planId: subscription.planId, subscriptionId: subscription.id };
    }

    if (input.subscriptionId) {
      const subscription = await this.subscriptions.findByIdOrThrow(input.subscriptionId);

      if (subscription.userId !== input.userId) {
        throw new BadRequestException(PROMOTION_INVALID_CODE_MESSAGE);
      }

      return { planId: subscription.planId, subscriptionId: subscription.id };
    }

    if (!input.planId) {
      throw new BadRequestException(PROMOTION_INVALID_CODE_MESSAGE);
    }

    await this.plans.findByIdOrThrow(input.planId);

    return { planId: input.planId };
  }

  private assertPromotionActive(promotion: PromotionEntity, now: Date): void {
    if (!promotion.isActive) {
      throw new BadRequestException(PROMOTION_INVALID_CODE_MESSAGE);
    }

    if (now < promotion.redeemableFrom || now > promotion.redeemableTo) {
      throw new BadRequestException(PROMOTION_INVALID_CODE_MESSAGE);
    }
  }

  private assertSubscriptionEligibility(promotion: PromotionEntity, context: PromotionRedemptionContext): void {
    const eligibility = promotion.subscriptionEligibility;

    if (eligibility === PromotionSubscriptionEligibility.NEW && context === PromotionRedemptionContext.EXISTING) {
      throw new BadRequestException(PROMOTION_INVALID_CODE_MESSAGE);
    }

    if (eligibility === PromotionSubscriptionEligibility.EXISTING && context === PromotionRedemptionContext.NEW) {
      throw new BadRequestException(PROMOTION_INVALID_CODE_MESSAGE);
    }
  }

  private assertPlanEligible(promotion: PromotionEntity, planId: string): void {
    if (!isPlanEligible(promotion, planId)) {
      void this.auditLog.log({
        process: 'promotion.validate',
        level: 'warn',
        message: 'Promotion plan not eligible',
        context: { promotionId: promotion.id, planId, reason: 'promotion.plan_not_eligible' },
      });

      throw new BadRequestException(PROMOTION_INVALID_CODE_MESSAGE);
    }
  }

  private assertExistingSubscriptionStatus(status: SubscriptionStatus): void {
    const allowed = [
      SubscriptionStatus.ACTIVE,
      SubscriptionStatus.PENDING_BACKORDER,
      SubscriptionStatus.PENDING_CANCEL,
    ];

    if (!allowed.includes(status)) {
      throw new BadRequestException(PROMOTION_INVALID_CODE_MESSAGE);
    }
  }

  private async assertSubscriptionOwnership(
    userId: string,
    subscriptionId: string,
    context: PromotionRedemptionContext,
  ): Promise<void> {
    const subscription = await this.subscriptions.findByIdOrThrow(subscriptionId);

    if (subscription.userId !== userId) {
      throw new BadRequestException(PROMOTION_INVALID_CODE_MESSAGE);
    }

    if (context === PromotionRedemptionContext.EXISTING) {
      this.assertExistingSubscriptionStatus(subscription.status);
    }
  }

  private async assertUsageLimits(promotion: PromotionEntity, userId: string): Promise<void> {
    if (promotion.maxTotalRedemptions != null) {
      const total = await this.promotionRedemptionsRepository.countByPromotion(promotion.id);

      if (total >= promotion.maxTotalRedemptions) {
        throw new BadRequestException(PROMOTION_INVALID_CODE_MESSAGE);
      }
    }

    const userCount = await this.promotionRedemptionsRepository.countByPromotionAndUser(promotion.id, userId);

    if (userCount >= promotion.maxPerUserRedemptions) {
      throw new BadRequestException(PROMOTION_INVALID_CODE_MESSAGE);
    }
  }

  private async logRejection(reason: string, input: PromotionValidationInput): Promise<void> {
    await this.auditLog.log({
      process: 'promotion.validate',
      level: 'warn',
      message: 'Promotion validation failed',
      userId: input.userId,
      context: { reason, code: normalizePromotionCode(input.code), redemptionContext: input.redemptionContext },
    });
  }
}
