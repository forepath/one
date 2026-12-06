import { DEFAULT_CURRENCY, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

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
import { BillingNotificationPublisher } from '../notifications/billing-notification.publisher';
import { PromotionRedemptionsRepository } from '../repositories/promotion-redemptions.repository';
import { PromotionsRepository } from '../repositories/promotions.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';
import { recordPromotionRedeemed } from '../utils/billing-metrics.utils';
import {
  buildActivePromotionDisplay,
  buildAdvantageAmounts,
  buildAdvantageSummary,
  computeBenefitWindow,
  normalizePromotionCode,
  resolveValidatedBenefitStart,
} from '../utils/promotion-advantage.util';

import { BillingAuditLogService } from './billing-audit-log.service';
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
    private readonly auditLog: BillingAuditLogService,
    @Optional() private readonly currencyPricing?: CurrencyPricingService,
    @Optional() private readonly customerCurrency?: CustomerCurrencyService,
    @Optional() private readonly notifications?: BillingNotificationPublisher,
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
          : undefined,
      benefitStartsAt: preview.benefitStartsAt.toISOString(),
      benefitEndsAt: preview.benefitEndsAt?.toISOString(),
      applicablePlanIds: promotion.applicablePlanIds ?? null,
    };

    if (redemptionContext === PromotionRedemptionContext.EXISTING && target.subscriptionId) {
      const subscription = await this.subscriptionsRepository.findByIdOrThrow(target.subscriptionId);
      const plan = await this.servicePlansRepository.findByIdOrThrow(target.planId);
      const pricing = await this.pricingService.calculate(plan);
      const chargePeriod = await this.subscriptionChargePeriodService.resolveChargePeriod(
        subscription,
        plan,
        pricing.totalPrice,
        new Date(),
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
    const plan = subscription ? await this.servicePlansRepository.findById(subscription.planId) : undefined;
    const currency = normalizeCurrency(redemption.currency);
    const fixedAmount = await this.redeemedFixedAmount(promotion, redemption, currency);
    const display = buildActivePromotionDisplay(redemption, currency, fixedAmount);

    return {
      id: redemption.id,
      code: redemption.codeSnapshot,
      promotionName: promotion.name,
      subscriptionId: redemption.subscriptionId,
      subscriptionNumber: subscription?.number,
      planName: plan?.name,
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
