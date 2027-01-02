import { AUDIT_LOGS, type AuditLogsApi } from '@decabill/platform-api';
import { DEFAULT_CURRENCY, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { Inject, BadRequestException, Injectable, Optional } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import { planPricingViewFor } from '../cloud-accounts/utils/customer-cloud-pricing.utils';
import { CatalogPriceTargetType } from '../constants/catalog-price.constants';
import {
  PROMOTION_INVALID_CODE_MESSAGE,
  PromotionAdvantageType,
  PromotionRedemptionContext,
  PromotionRedemptionStatus,
} from '../constants/promotion.constants';
import type { PromotionRedemptionResponseDto, PromotionValidationResponseDto } from '../dto/promotion.dto';
import type { PromotionRedemptionEntity } from '../entities/promotion-redemption.entity';
import type { PromotionEntity } from '../entities/promotion.entity';
import { PromotionsEventsService } from '../notifications/promotions/promotions-events.service';
import { PromotionRedemptionsRepository } from '../repositories/promotion-redemptions.repository';
import { PromotionsRepository } from '../repositories/promotions.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';
import { recordPromotionRedeemed } from '../utils/billing-metrics.utils';
import { subscriptionPlan } from '../utils/plan-commercial-pricing.utils';
import {
  buildActivePromotionDisplay,
  buildAdvantageAmounts,
  buildAdvantageSummary,
  computeBenefitWindow,
  normalizePromotionCode,
  percentageConfig,
  resolvePlanScope,
  resolveValidatedBenefitStart,
} from '../utils/promotion-advantage.util';

import { CurrencyPriceUnavailableException, CurrencyPricingService } from './currency-pricing.service';
import { CustomerCurrencyService } from './customer-currency.service';
import { PricingService } from './pricing.service';
import { PromotionValidationService } from './promotion-validation.service';
import type { ResolvedPromotionTarget } from './promotion-validation.service';
import { SubscriptionChargePeriodService } from './subscription-charge-period.service';

@Injectable()
export class PromotionRedemptionService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly promotionValidationService: PromotionValidationService,
    private readonly promotionsRepository: PromotionsRepository,
    private readonly promotionRedemptionsRepository: PromotionRedemptionsRepository,
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly pricingService: PricingService,
    private readonly subscriptionChargePeriodService: SubscriptionChargePeriodService,
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
    @Optional() private readonly currencyPricing?: CurrencyPricingService,
    @Optional() private readonly customerCurrency?: CustomerCurrencyService,
    @Optional() private readonly notifications?: PromotionsEventsService,
  ) {}

  /**
   * Fixed amount (net) of a fixed-amount promotion in `currency`: EUR → the promotion's own amount; other currencies
   * → the explicit price (catalog price target `promotion`), else derived from EUR at the ECB rate of `date`.
   *
   * @throws CurrencyPriceUnavailableException (400) when it has to be derived and no rate exists.
   */
  async fixedAmountIn(
    promotion: PromotionEntity,
    currency: string,
    options: { date?: Date; manager?: EntityManager } = {},
  ): Promise<number> {
    const eurAmount = Number((promotion.advantageConfig as { amountNet?: number }).amountNet ?? 0);
    const code = normalizeCurrency(currency);

    if (code === DEFAULT_CURRENCY || !this.currencyPricing) {
      return eurAmount;
    }

    return (
      await this.currencyPricing.price(CatalogPriceTargetType.PROMOTION, promotion.id, eurAmount, code, {
        date: options.date,
        manager: options.manager,
      })
    ).amount;
  }

  /**
   * Cap of a percentage discount per invoice (net) in `currency`, `null` without a cap. The cap is stored in EUR; other
   * currencies are derived at the ECB rate of `date` (default today). Invoice calculation converts it the same way
   * at the rate of the redemption day (see `PromotionApplicationService`).
   *
   * @throws CurrencyPriceUnavailableException (400) when it has to be derived and no rate exists.
   */
  async maxDiscountIn(
    promotion: PromotionEntity,
    currency: string,
    options: { date?: Date; manager?: EntityManager } = {},
  ): Promise<number | null> {
    if (promotion.advantageType !== PromotionAdvantageType.PERCENTAGE) {
      return null;
    }

    const { maxDiscountNet } = percentageConfig(promotion);

    if (maxDiscountNet == null) {
      return null;
    }

    const code = normalizeCurrency(currency);

    if (code === DEFAULT_CURRENCY || !this.currencyPricing) {
      return maxDiscountNet;
    }

    return (await this.currencyPricing.deriveFromEur(maxDiscountNet, code, options)).amount;
  }

  /** Currency a redemption is bound to: the subscription's (snapshot), else the customer's billing currency. */
  private async redemptionCurrency(userId: string, subscriptionCurrency?: string | null): Promise<string> {
    if (subscriptionCurrency) {
      return normalizeCurrency(subscriptionCurrency);
    }

    return this.customerCurrency ? await this.customerCurrency.resolve(userId) : DEFAULT_CURRENCY;
  }

  async validate(
    userId: string,
    code: string,
    redemptionContext: PromotionRedemptionContext,
    options: { subscriptionId?: string; planId?: string },
  ): Promise<PromotionValidationResponseDto> {
    try {
      const { promotion, target } = await this.promotionValidationService.validatePromotion({
        userId,
        code,
        redemptionContext,
        subscriptionId: options.subscriptionId,
        planId: options.planId,
      });

      return await this.buildValidationSuccess(userId, promotion, target, redemptionContext);
    } catch (error) {
      if (error instanceof CurrencyPriceUnavailableException) {
        return { valid: false, message: error.message };
      }

      if (error instanceof BadRequestException) {
        return { valid: false, message: PROMOTION_INVALID_CODE_MESSAGE };
      }

      throw error;
    }
  }

  async redeem(
    userId: string,
    code: string,
    subscriptionId: string,
    redemptionContext: PromotionRedemptionContext,
    options?: { benefitStartsAt?: string; currency?: string },
  ): Promise<PromotionRedemptionResponseDto> {
    const normalized = normalizePromotionCode(code);
    const promotion = await this.promotionValidationService.resolvePromotion(normalized);
    const { response, redeemed } = await this.dataSource.transaction(async (manager) => {
      const locked = await this.promotionsRepository.findByIdForUpdate(promotion.id, manager);

      if (!locked) {
        throw new BadRequestException(PROMOTION_INVALID_CODE_MESSAGE);
      }

      await this.promotionValidationService.validatePromotion({
        userId,
        code: normalized,
        redemptionContext,
        subscriptionId,
      });

      const hasActiveRedemption = await this.promotionRedemptionsRepository.hasActiveRedemptionForSubscription(
        locked.id,
        subscriptionId,
        manager,
      );

      if (hasActiveRedemption) {
        throw new BadRequestException(PROMOTION_INVALID_CODE_MESSAGE);
      }

      const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);
      const currency = await this.redemptionCurrency(userId, subscription.currency);

      // A redemption is bound to the currency of its subscription; credit validated in another one is not converted.
      if (options?.currency && normalizeCurrency(options.currency) !== currency) {
        throw new BadRequestException(
          `This promotion was checked in ${normalizeCurrency(options.currency)}, but the subscription is billed in ${currency}; check the code again`,
        );
      }

      const benefitReference = resolveValidatedBenefitStart(options?.benefitStartsAt);
      const fixedAmount =
        locked.advantageType === PromotionAdvantageType.FIXED_AMOUNT_NET
          ? await this.fixedAmountIn(locked, currency, { manager })
          : undefined;

      // Percentage caps are converted per invoice; fail now (400) when the currency has no rate at all.
      await this.maxDiscountIn(locked, currency, { manager });

      const benefit = computeBenefitWindow(locked, benefitReference, fixedAmount);
      const now = new Date();
      const redemption = await this.promotionRedemptionsRepository.create(
        {
          promotionId: locked.id,
          userId,
          subscriptionId,
          codeSnapshot: locked.code,
          redemptionContext,
          status: PromotionRedemptionStatus.ACTIVE,
          redeemedAt: now,
          benefitStartsAt: benefit.benefitStartsAt,
          benefitEndsAt: benefit.benefitEndsAt,
          remainingAmountNet: benefit.remainingAmountNet,
          remainingBillingPeriods: benefit.remainingBillingPeriods,
          currency,
        },
        manager,
      );

      await this.auditLog.log({
        process: 'promotion.redeem',
        level: 'info',
        message: 'Promotion redeemed',
        userId,
        context: { promotionId: locked.id, redemptionId: redemption.id, subscriptionId, currency },
      });

      redemption.promotion = locked;

      return {
        response: await this.mapRedemptionEntity(redemption),
        redeemed: { promotionId: locked.id, redemptionId: redemption.id, code: locked.code, currency },
      };
    });

    // After the commit: the redemption is visible to webhook consumers that read it back.
    this.notifications?.publishPromotionRedemptionCreated({ ...redeemed, subscriptionId, userId });
    recordPromotionRedeemed();

    return response;
  }

  /**
   * Redeems a code for a new article order: one redemption covering the order's eligible articles (only those are
   * discounted, once, on the order's invoice). Same locking and revalidation as `redeem`; the fixed amount is
   * converted into the order currency now, a percentage cap is checked to be convertible (no rate: 400).
   *
   * @throws BadRequestException (generic message) when the code is invalid, exhausted or covers none of the articles.
   */
  async redeemForArticleOrder(
    userId: string,
    code: string,
    articleOrderId: string,
    articleIds: string[],
    currency: string,
  ): Promise<PromotionRedemptionResponseDto> {
    const normalized = normalizePromotionCode(code);
    const promotion = await this.promotionValidationService.resolvePromotion(normalized);
    const orderCurrency = normalizeCurrency(currency);
    const { response, redeemed } = await this.dataSource.transaction(async (manager) => {
      const locked = await this.promotionsRepository.findByIdForUpdate(promotion.id, manager);

      if (!locked) {
        throw new BadRequestException(PROMOTION_INVALID_CODE_MESSAGE);
      }

      const uniqueArticleIds = [...new Set(articleIds)];
      const { eligibleKeys } = await this.promotionValidationService.validateForCart(
        userId,
        normalized,
        uniqueArticleIds.map((articleId) => ({ key: articleId, articleId })),
      );

      if (eligibleKeys.length === 0) {
        throw new BadRequestException(PROMOTION_INVALID_CODE_MESSAGE);
      }

      const fixedAmount =
        locked.advantageType === PromotionAdvantageType.FIXED_AMOUNT_NET
          ? await this.fixedAmountIn(locked, orderCurrency, { manager })
          : undefined;

      // Fails early (400) when the cap cannot be converted into the order currency.
      await this.maxDiscountIn(locked, orderCurrency, { manager });

      const now = new Date();
      const redemption = await this.promotionRedemptionsRepository.create(
        {
          promotionId: locked.id,
          userId,
          subscriptionId: null,
          articleOrderId,
          articleIds: eligibleKeys,
          codeSnapshot: locked.code,
          redemptionContext: PromotionRedemptionContext.NEW,
          status: PromotionRedemptionStatus.ACTIVE,
          redeemedAt: now,
          benefitStartsAt: now,
          // Fixed amounts: the credit for this order; percentages: applied once (no period counter).
          remainingAmountNet: fixedAmount,
          currency: orderCurrency,
        },
        manager,
      );

      await this.auditLog.log({
        process: 'promotion.redeem',
        level: 'info',
        message: 'Promotion redeemed for an article order',
        userId,
        context: {
          promotionId: locked.id,
          redemptionId: redemption.id,
          articleOrderId,
          articles: eligibleKeys.length,
          currency: orderCurrency,
        },
      });

      redemption.promotion = locked;

      return {
        response: await this.mapRedemptionEntity(redemption),
        redeemed: { promotionId: locked.id, redemptionId: redemption.id, code: locked.code, currency: orderCurrency },
      };
    });

    this.notifications?.publishPromotionRedemptionCreated({
      ...redeemed,
      subscriptionId: null,
      articleOrderId,
      userId,
    });
    recordPromotionRedeemed();

    return response;
  }

  /** Cancels the redemptions of a cancelled or declined article order (their codes count as used). */
  async cancelForArticleOrder(articleOrderId: string): Promise<void> {
    const cancelled = await this.promotionRedemptionsRepository.cancelForArticleOrder(articleOrderId);

    if (cancelled > 0) {
      await this.auditLog.log({
        process: 'promotion.redemption_cancelled',
        level: 'info',
        message: 'Promotion redemptions of an article order cancelled',
        context: { articleOrderId, redemptions: cancelled },
      });
    }
  }

  async listForUser(userId: string, limit: number, offset: number, search?: string) {
    const { items, total } = await this.promotionRedemptionsRepository.findByUser(userId, limit, offset, search);

    return {
      items: await Promise.all(items.map((item) => this.mapRedemptionEntity(item))),
      total,
      limit,
      offset,
    };
  }

  async listActiveForUser(userId: string, limit: number, offset: number, search?: string) {
    const { items, total } = await this.promotionRedemptionsRepository.findActiveByUser(userId, limit, offset, search);

    return {
      items: await Promise.all(items.map((item) => this.mapRedemptionEntity(item))),
      total,
      limit,
      offset,
    };
  }

  private async buildValidationSuccess(
    userId: string,
    promotion: PromotionEntity,
    target: ResolvedPromotionTarget,
    redemptionContext: PromotionRedemptionContext,
  ): Promise<PromotionValidationResponseDto> {
    const isFixed = promotion.advantageType === PromotionAdvantageType.FIXED_AMOUNT_NET;
    // The currency the code would be redeemed in: the subscription's, else the customer's billing currency.
    const targetSubscription =
      isFixed && target.subscriptionId ? await this.subscriptionsRepository.findById(target.subscriptionId) : null;
    const currency = isFixed ? await this.redemptionCurrency(userId, targetSubscription?.currency) : undefined;
    const fixedAmount = isFixed && currency ? await this.fixedAmountIn(promotion, currency) : undefined;
    const preview = computeBenefitWindow(promotion, new Date(), fixedAmount);
    const response: PromotionValidationResponseDto = {
      valid: true,
      code: promotion.code,
      promotionName: promotion.name,
      subscriptionEligibility: promotion.subscriptionEligibility,
      advantageType: promotion.advantageType,
      advantageSummary: buildAdvantageSummary(promotion, currency, fixedAmount),
      amountNet: isFixed ? preview.remainingAmountNet : undefined,
      currency,
      days:
        promotion.advantageType === PromotionAdvantageType.FREE_DAYS
          ? (promotion.advantageConfig as { days: number }).days
          : undefined,
      periods:
        promotion.advantageType === PromotionAdvantageType.FREE_BILLING_PERIODS
          ? (promotion.advantageConfig as { periods: number }).periods
          : promotion.advantageType === PromotionAdvantageType.PERCENTAGE
            ? (percentageConfig(promotion).billingPeriods ?? undefined)
            : undefined,
      benefitStartsAt: preview.benefitStartsAt.toISOString(),
      benefitEndsAt: preview.benefitEndsAt?.toISOString(),
      applicablePlanIds: promotion.applicablePlanIds ?? null,
      planScope: resolvePlanScope(promotion),
    };

    if (promotion.advantageType === PromotionAdvantageType.PERCENTAGE) {
      const capCurrency = await this.redemptionCurrency(userId, null);

      response.percent = percentageConfig(promotion).percent;

      const cap = await this.maxDiscountIn(promotion, capCurrency);

      if (cap != null) {
        response.maxDiscountNet = cap;
        response.currency = capCurrency;
      }
    }

    if (redemptionContext === PromotionRedemptionContext.EXISTING && target.subscriptionId) {
      const subscription = await this.subscriptionsRepository.findByIdOrThrow(target.subscriptionId);
      const plan = planPricingViewFor(
        subscriptionPlan(await this.servicePlansRepository.findByIdOrThrow(target.planId), subscription),
        subscription.priceVariant,
      );
      const pricing = await this.pricingService.calculate(plan);
      const chargePeriod = await this.subscriptionChargePeriodService.resolveChargePeriod(
        subscription,
        plan,
        pricing.totalPrice,
        { until: new Date() },
      );

      if (chargePeriod) {
        response.chargePeriodStart = chargePeriod.periodStart.toISOString();
        response.chargePeriodEnd = chargePeriod.periodEnd.toISOString();
      }
    }

    return response;
  }

  async mapRedemptionEntity(redemption: PromotionRedemptionEntity): Promise<PromotionRedemptionResponseDto> {
    const promotion = redemption.promotion;

    if (!promotion) {
      throw new BadRequestException('Promotion not found for redemption');
    }

    const subscription = redemption.subscriptionId
      ? await this.subscriptionsRepository.findById(redemption.subscriptionId)
      : null;
    const articleOrderNumber = redemption.articleOrderId ? redemption.articleOrder?.orderNumber : undefined;
    const plan = subscription ? await this.servicePlansRepository.findById(subscription.planId) : undefined;
    const currency = normalizeCurrency(redemption.currency);
    const fixedAmount = await this.redeemedFixedAmount(promotion, redemption, currency);
    const display = buildActivePromotionDisplay(redemption, currency, fixedAmount);

    return {
      id: redemption.id,
      code: redemption.codeSnapshot,
      promotionName: promotion.name,
      subscriptionId: redemption.subscriptionId ?? null,
      subscriptionNumber: subscription?.number,
      planName: plan?.name,
      articleOrderId: redemption.articleOrderId ?? null,
      articleOrderNumber,
      articleIds: redemption.articleOrderId ? (redemption.articleIds ?? []) : null,
      redemptionContext: redemption.redemptionContext,
      status: redemption.status,
      redeemedAt: redemption.redeemedAt.toISOString(),
      advantageType: promotion.advantageType,
      advantageSummary: buildAdvantageSummary(promotion, currency, fixedAmount),
      ...buildAdvantageAmounts(promotion, currency, fixedAmount),
      validFrom: display.validFrom.toISOString(),
      validTo: display.validTo?.toISOString(),
      remainingMonetaryNet: display.remainingMonetaryNet,
      remainingPeriods: display.remainingPeriods,
    };
  }

  /**
   * Fixed amount of a redemption in its currency for display: EUR → the promotion amount (unchanged behaviour);
   * other currencies → explicit price or the amount derived at the rate of the redemption day; without a rate the
   * remaining amount (already in that currency), never the EUR amount under another currency code.
   */
  private async redeemedFixedAmount(
    promotion: PromotionEntity,
    redemption: PromotionRedemptionEntity,
    currency: string,
  ): Promise<number | undefined> {
    if (promotion.advantageType !== PromotionAdvantageType.FIXED_AMOUNT_NET || currency === DEFAULT_CURRENCY) {
      return undefined;
    }

    try {
      return await this.fixedAmountIn(promotion, currency, { date: redemption.redeemedAt });
    } catch (error) {
      if (error instanceof CurrencyPriceUnavailableException) {
        return Number(redemption.remainingAmountNet ?? 0);
      }

      throw error;
    }
  }
}
