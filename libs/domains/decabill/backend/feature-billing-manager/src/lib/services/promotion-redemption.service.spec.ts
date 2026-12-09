import { BadRequestException } from '@nestjs/common';

import {
  PROMOTION_INVALID_CODE_MESSAGE,
  PromotionAdvantageType,
  PromotionRedemptionContext,
  PromotionRedemptionStatus,
} from '../constants/promotion.constants';

import { CurrencyPriceUnavailableException } from './currency-pricing.service';
import { PromotionRedemptionService } from './promotion-redemption.service';

describe('PromotionRedemptionService', () => {
  const dataSource = {
    transaction: jest.fn(async (callback: (manager: { id: string }) => Promise<unknown>) =>
      callback({ id: 'tx-manager' }),
    ),
  };
  const promotionValidationService = {
    validatePromotion: jest.fn(),
    validateForCart: jest.fn(),
    resolvePromotion: jest.fn(),
  };
  const promotionsRepository = {
    findByIdForUpdate: jest.fn(),
  };
  const promotionRedemptionsRepository = {
    create: jest.fn(),
    findByIdOrThrow: jest.fn(),
    hasActiveRedemptionForSubscription: jest.fn(),
    findActiveByUser: jest.fn(),
    findByUser: jest.fn(),
  };
  const subscriptionsRepository = {
    findByIdOrThrow: jest.fn(),
    findById: jest.fn(),
  };
  const servicePlansRepository = {
    findByIdOrThrow: jest.fn(),
    findById: jest.fn(),
  };
  const pricingService = {
    calculate: jest.fn(),
  };
  const subscriptionChargePeriodService = {
    resolveChargePeriod: jest.fn(),
  };
  const auditLog = {
    log: jest.fn(),
  };
  const basePromotion = {
    id: 'promo-1',
    code: 'SAVE10',
    name: 'Save 10',
    advantageType: PromotionAdvantageType.FIXED_AMOUNT_NET,
    advantageConfig: { amountNet: 10 },
    subscriptionEligibility: 'both',
    applicablePlanIds: null,
  };
  let service: PromotionRedemptionService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new PromotionRedemptionService(
      dataSource as never,
      promotionValidationService as never,
      promotionsRepository as never,
      promotionRedemptionsRepository as never,
      subscriptionsRepository as never,
      servicePlansRepository as never,
      pricingService as never,
      subscriptionChargePeriodService as never,
      auditLog as never,
    );
    promotionValidationService.resolvePromotion.mockResolvedValue(basePromotion);
    promotionValidationService.validatePromotion.mockResolvedValue({
      promotion: basePromotion,
      target: { planId: 'plan-1', subscriptionId: 'sub-1' },
    });
    promotionsRepository.findByIdForUpdate.mockResolvedValue(basePromotion);
    promotionRedemptionsRepository.hasActiveRedemptionForSubscription.mockResolvedValue(false);
    promotionRedemptionsRepository.create.mockResolvedValue({
      id: 'red-1',
      codeSnapshot: 'SAVE10',
      subscriptionId: 'sub-1',
      redemptionContext: PromotionRedemptionContext.EXISTING,
      status: PromotionRedemptionStatus.ACTIVE,
      redeemedAt: new Date('2026-01-01T00:00:00Z'),
      benefitStartsAt: new Date('2026-01-01T00:00:00Z'),
      benefitEndsAt: null,
      remainingAmountNet: 10,
      remainingBillingPeriods: null,
      promotion: basePromotion,
    });
    promotionRedemptionsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'red-1',
      codeSnapshot: 'SAVE10',
      subscriptionId: 'sub-1',
      redemptionContext: PromotionRedemptionContext.EXISTING,
      status: PromotionRedemptionStatus.ACTIVE,
      redeemedAt: new Date('2026-01-01T00:00:00Z'),
      benefitStartsAt: new Date('2026-01-01T00:00:00Z'),
      promotion: basePromotion,
    });
    subscriptionsRepository.findById.mockResolvedValue({
      id: 'sub-1',
      planId: 'plan-1',
      number: 'SUB-1',
    });
    servicePlansRepository.findById.mockResolvedValue({ id: 'plan-1', name: 'Basic' });
  });

  it('returns invalid validation response for bad codes', async () => {
    promotionValidationService.validatePromotion.mockRejectedValue(new BadRequestException('bad'));

    const result = await service.validate('user-1', 'BAD', PromotionRedemptionContext.NEW, { planId: 'plan-1' });

    expect(result).toEqual({ valid: false, message: PROMOTION_INVALID_CODE_MESSAGE });
  });

  it('returns validation success with charge period for existing subscriptions', async () => {
    subscriptionsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'sub-1',
      planId: 'plan-1',
    });
    servicePlansRepository.findByIdOrThrow.mockResolvedValue({ id: 'plan-1' });
    pricingService.calculate.mockReturnValue({ totalPrice: 49.99 });
    subscriptionChargePeriodService.resolveChargePeriod.mockResolvedValue({
      periodStart: new Date('2026-01-01T00:00:00Z'),
      periodEnd: new Date('2026-02-01T00:00:00Z'),
      baseAmount: 49.99,
    });

    const result = await service.validate('user-1', 'SAVE10', PromotionRedemptionContext.EXISTING, {
      subscriptionId: 'sub-1',
    });

    expect(result.valid).toBe(true);
    expect(result.chargePeriodStart).toBeDefined();
    expect(result.chargePeriodEnd).toBeDefined();
  });

  it('redeems promotion inside transaction and uses validated benefit start', async () => {
    const validatedStart = new Date().toISOString();

    await service.redeem('user-1', 'SAVE10', 'sub-1', PromotionRedemptionContext.EXISTING, {
      benefitStartsAt: validatedStart,
    });

    expect(dataSource.transaction).toHaveBeenCalled();
    expect(promotionsRepository.findByIdForUpdate).toHaveBeenCalledWith('promo-1', { id: 'tx-manager' });
    expect(promotionRedemptionsRepository.hasActiveRedemptionForSubscription).toHaveBeenCalledWith('promo-1', 'sub-1', {
      id: 'tx-manager',
    });
    expect(promotionRedemptionsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        benefitStartsAt: new Date(validatedStart),
        status: PromotionRedemptionStatus.ACTIVE,
      }),
      { id: 'tx-manager' },
    );
    expect(auditLog.log).toHaveBeenCalled();
  });

  it('rejects duplicate active redemption for subscription', async () => {
    promotionRedemptionsRepository.hasActiveRedemptionForSubscription.mockResolvedValue(true);

    await expect(service.redeem('user-1', 'SAVE10', 'sub-1', PromotionRedemptionContext.EXISTING)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('lists active and historical redemptions for user', async () => {
    const redemption = {
      id: 'red-1',
      codeSnapshot: 'SAVE10',
      subscriptionId: 'sub-1',
      redemptionContext: PromotionRedemptionContext.EXISTING,
      status: PromotionRedemptionStatus.ACTIVE,
      redeemedAt: new Date('2026-01-01T00:00:00Z'),
      benefitStartsAt: new Date('2026-01-01T00:00:00Z'),
      promotion: basePromotion,
    };

    promotionRedemptionsRepository.findActiveByUser.mockResolvedValue({ items: [redemption], total: 1 });
    promotionRedemptionsRepository.findByUser.mockResolvedValue({ items: [redemption], total: 1 });

    const active = await service.listActiveForUser('user-1', 10, 0);
    const history = await service.listForUser('user-1', 10, 0);

    expect(active.items).toHaveLength(1);
    expect(active.items[0].code).toBe('SAVE10');
    // Additive structured advantage (DB-03): the client formats the money itself.
    expect(active.items[0]).toEqual(
      expect.objectContaining({ advantageSummary: '10.00 EUR credit', amountNet: 10, currency: 'EUR' }),
    );
    expect(history.items).toHaveLength(1);
  });

  describe('currencies', () => {
    const currencyPricing = { price: jest.fn(), deriveFromEur: jest.fn() };
    const customerCurrency = { resolve: jest.fn() };
    let multi: PromotionRedemptionService;

    beforeEach(() => {
      multi = new PromotionRedemptionService(
        dataSource as never,
        promotionValidationService as never,
        promotionsRepository as never,
        promotionRedemptionsRepository as never,
        subscriptionsRepository as never,
        servicePlansRepository as never,
        pricingService as never,
        subscriptionChargePeriodService as never,
        auditLog as never,
        currencyPricing as never,
        customerCurrency as never,
      );
      customerCurrency.resolve.mockResolvedValue('EUR');
      currencyPricing.price.mockImplementation(async (_t, _id, eurAmount: number, currency: string) => ({
        amount: currency === 'EUR' ? eurAmount : 11.5,
        currency,
        source: currency === 'EUR' ? 'eur' : 'explicit',
      }));
      promotionValidationService.validatePromotion.mockResolvedValue({
        promotion: basePromotion,
        target: { planId: 'plan-1' },
      });
      subscriptionsRepository.findByIdOrThrow.mockResolvedValue({ id: 'sub-1', planId: 'plan-1', currency: 'EUR' });
    });

    it('EUR customers: validation in EUR with the promotion amount, no pricing lookup', async () => {
      const result = await multi.validate('user-1', 'SAVE10', PromotionRedemptionContext.NEW, { planId: 'plan-1' });

      expect(result).toEqual(
        expect.objectContaining({ valid: true, amountNet: 10, currency: 'EUR', advantageSummary: '10.00 EUR credit' }),
      );
      expect(currencyPricing.price).not.toHaveBeenCalled();
    });

    it('validates in the customer currency (explicit or derived fixed amount)', async () => {
      customerCurrency.resolve.mockResolvedValue('USD');

      const result = await multi.validate('user-1', 'SAVE10', PromotionRedemptionContext.NEW, { planId: 'plan-1' });

      expect(customerCurrency.resolve).toHaveBeenCalledWith('user-1');
      expect(currencyPricing.price).toHaveBeenCalledWith('promotion', 'promo-1', 10, 'USD', expect.any(Object));
      expect(result).toEqual(
        expect.objectContaining({
          valid: true,
          amountNet: 11.5,
          currency: 'USD',
          advantageSummary: '11.50 USD credit',
        }),
      );
    });

    it('uses the subscription currency when the code targets an existing subscription', async () => {
      customerCurrency.resolve.mockResolvedValue('USD');
      promotionValidationService.validatePromotion.mockResolvedValue({
        promotion: basePromotion,
        target: { planId: 'plan-1', subscriptionId: 'sub-1' },
      });
      subscriptionsRepository.findById.mockResolvedValue({ id: 'sub-1', planId: 'plan-1', currency: 'GBP' });
      subscriptionsRepository.findByIdOrThrow.mockResolvedValue({ id: 'sub-1', planId: 'plan-1', currency: 'GBP' });
      servicePlansRepository.findByIdOrThrow.mockResolvedValue({ id: 'plan-1' });
      pricingService.calculate.mockReturnValue({ totalPrice: 10 });
      subscriptionChargePeriodService.resolveChargePeriod.mockResolvedValue(null);

      const result = await multi.validate('user-1', 'SAVE10', PromotionRedemptionContext.EXISTING, {
        subscriptionId: 'sub-1',
      });

      expect(result.currency).toBe('GBP');
      expect(customerCurrency.resolve).not.toHaveBeenCalled();
    });

    it('answers invalid with a clear message when the amount has no exchange rate', async () => {
      customerCurrency.resolve.mockResolvedValue('USD');
      currencyPricing.price.mockRejectedValue(new CurrencyPriceUnavailableException('USD', '2026-12-03'));

      const result = await multi.validate('user-1', 'SAVE10', PromotionRedemptionContext.NEW, { planId: 'plan-1' });

      expect(result.valid).toBe(false);
      expect(result.message).toMatch(/No price in USD/);
    });

    it('percentage-free advantages (free days) carry no currency and need no pricing', async () => {
      const freeDays = {
        ...basePromotion,
        advantageType: PromotionAdvantageType.FREE_DAYS,
        advantageConfig: { days: 7 },
      };

      promotionValidationService.validatePromotion.mockResolvedValue({
        promotion: freeDays,
        target: { planId: 'plan-1' },
      });

      const result = await multi.validate('user-1', 'SAVE10', PromotionRedemptionContext.NEW, { planId: 'plan-1' });

      expect(result.currency).toBeUndefined();
      expect(result.days).toBe(7);
      expect(currencyPricing.price).not.toHaveBeenCalled();
    });

    it('redeem binds the redemption to the subscription currency with the amount in that currency', async () => {
      subscriptionsRepository.findByIdOrThrow.mockResolvedValue({ id: 'sub-1', planId: 'plan-1', currency: 'usd' });

      await multi.redeem('user-1', 'SAVE10', 'sub-1', PromotionRedemptionContext.NEW);

      expect(promotionRedemptionsRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ currency: 'USD', remainingAmountNet: 11.5 }),
        { id: 'tx-manager' },
      );
      expect(currencyPricing.price).toHaveBeenCalledWith('promotion', 'promo-1', 10, 'USD', {
        date: undefined,
        manager: { id: 'tx-manager' },
      });
    });

    it('redeem stores EUR explicitly for EUR subscriptions (amount unchanged)', async () => {
      await multi.redeem('user-1', 'SAVE10', 'sub-1', PromotionRedemptionContext.NEW);

      expect(promotionRedemptionsRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ currency: 'EUR', remainingAmountNet: 10 }),
        { id: 'tx-manager' },
      );
      expect(currencyPricing.price).not.toHaveBeenCalled();
    });

    it('redeem rejects a code validated in another currency than the subscription bills in', async () => {
      await expect(
        multi.redeem('user-1', 'SAVE10', 'sub-1', PromotionRedemptionContext.NEW, { currency: 'USD' }),
      ).rejects.toThrow(/checked in USD, but the subscription is billed in EUR/);
      expect(promotionRedemptionsRepository.create).not.toHaveBeenCalled();
    });

    it('redeem fails with 400 when the fixed amount has no rate', async () => {
      subscriptionsRepository.findByIdOrThrow.mockResolvedValue({ id: 'sub-1', planId: 'plan-1', currency: 'JPY' });
      currencyPricing.price.mockRejectedValue(new CurrencyPriceUnavailableException('JPY', '2026-12-03'));

      await expect(multi.redeem('user-1', 'SAVE10', 'sub-1', PromotionRedemptionContext.NEW)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(promotionRedemptionsRepository.create).not.toHaveBeenCalled();
    });

    it('maps redemptions in their own currency (amount at the redemption date)', async () => {
      const redeemedAt = new Date('2026-06-01T00:00:00Z');
      const redemption = {
        id: 'red-1',
        codeSnapshot: 'SAVE10',
        subscriptionId: 'sub-1',
        redemptionContext: PromotionRedemptionContext.NEW,
        status: PromotionRedemptionStatus.ACTIVE,
        redeemedAt,
        benefitStartsAt: redeemedAt,
        remainingAmountNet: '4.0000',
        currency: 'USD',
        promotion: basePromotion,
      };
      const mapped = await multi.mapRedemptionEntity(redemption as never);

      expect(currencyPricing.price).toHaveBeenCalledWith('promotion', 'promo-1', 10, 'USD', {
        date: redeemedAt,
        manager: undefined,
      });
      expect(mapped).toEqual(
        expect.objectContaining({
          amountNet: 11.5,
          currency: 'USD',
          advantageSummary: '11.50 USD credit',
          remainingMonetaryNet: 4,
        }),
      );

      currencyPricing.price.mockRejectedValue(new CurrencyPriceUnavailableException('USD', '2026-06-01'));
      // Without a rate the remaining amount (already in USD) is shown, never the EUR amount under USD.
      expect(await multi.mapRedemptionEntity(redemption as never)).toEqual(
        expect.objectContaining({ amountNet: 4, currency: 'USD' }),
      );
    });

    it('converts the percentage cap into other currencies at the ECB rate', async () => {
      const percentage = {
        ...basePromotion,
        advantageType: PromotionAdvantageType.PERCENTAGE,
        advantageConfig: { percent: 20, maxDiscountNet: 50 },
      };

      currencyPricing.deriveFromEur.mockResolvedValue({ amount: 55.25, currency: 'USD', source: 'derived' });

      expect(await multi.maxDiscountIn(percentage as never, 'EUR')).toBe(50);
      expect(await multi.maxDiscountIn(percentage as never, 'usd')).toBe(55.25);
      expect(currencyPricing.deriveFromEur).toHaveBeenCalledWith(50, 'USD', {});
      expect(await multi.maxDiscountIn({ ...percentage, advantageConfig: { percent: 20 } } as never, 'USD')).toBeNull();
      expect(await multi.maxDiscountIn(basePromotion as never, 'USD')).toBeNull();

      currencyPricing.deriveFromEur.mockRejectedValue(new CurrencyPriceUnavailableException('USD', '2026-12-03'));

      await expect(multi.maxDiscountIn(percentage as never, 'USD')).rejects.toBeInstanceOf(
        CurrencyPriceUnavailableException,
      );
    });
  });

  describe('article orders', () => {
    const notifications = { publishPromotionRedemptionCreated: jest.fn() };
    let withNotifications: PromotionRedemptionService;

    beforeEach(() => {
      withNotifications = new PromotionRedemptionService(
        dataSource as never,
        promotionValidationService as never,
        promotionsRepository as never,
        promotionRedemptionsRepository as never,
        subscriptionsRepository as never,
        servicePlansRepository as never,
        pricingService as never,
        subscriptionChargePeriodService as never,
        auditLog as never,
        undefined,
        undefined,
        notifications as never,
      );
      promotionValidationService.validateForCart.mockResolvedValue({
        promotion: basePromotion,
        eligibleKeys: ['article-1'],
        remainingRedemptions: 1,
      });
      promotionRedemptionsRepository.create.mockImplementation(async (data: Record<string, unknown>) => ({
        id: 'red-9',
        ...data,
      }));
    });

    it('redeems for the eligible articles of an order with the fixed amount in the order currency', async () => {
      const response = await withNotifications.redeemForArticleOrder(
        'user-1',
        'save10',
        'order-1',
        ['article-1', 'article-2', 'article-1'],
        'eur',
      );

      expect(promotionValidationService.validateForCart).toHaveBeenCalledWith('user-1', 'SAVE10', [
        { key: 'article-1', articleId: 'article-1' },
        { key: 'article-2', articleId: 'article-2' },
      ]);
      expect(promotionRedemptionsRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          subscriptionId: null,
          articleOrderId: 'order-1',
          articleIds: ['article-1'],
          redemptionContext: PromotionRedemptionContext.NEW,
          remainingAmountNet: 10,
          currency: 'EUR',
        }),
        { id: 'tx-manager' },
      );
      expect(notifications.publishPromotionRedemptionCreated).toHaveBeenCalledWith(
        expect.objectContaining({ redemptionId: 'red-9', subscriptionId: null, articleOrderId: 'order-1' }),
      );
      expect(response).toEqual(
        expect.objectContaining({ subscriptionId: null, articleOrderId: 'order-1', articleIds: ['article-1'] }),
      );
    });

    it('stores no credit for percentage codes', async () => {
      const percentage = {
        ...basePromotion,
        advantageType: PromotionAdvantageType.PERCENTAGE,
        advantageConfig: { percent: 10 },
      };

      promotionsRepository.findByIdForUpdate.mockResolvedValue(percentage);

      const response = await withNotifications.redeemForArticleOrder(
        'user-1',
        'SAVE10',
        'order-1',
        ['article-1'],
        'EUR',
      );

      expect(promotionRedemptionsRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ remainingAmountNet: undefined, articleIds: ['article-1'] }),
        expect.anything(),
      );
      expect(response).toEqual(expect.objectContaining({ percent: 10, advantageSummary: '10% off' }));
    });

    it('does not redeem when the code covers none of the articles', async () => {
      promotionValidationService.validateForCart.mockRejectedValue(
        new BadRequestException(PROMOTION_INVALID_CODE_MESSAGE),
      );

      await expect(
        withNotifications.redeemForArticleOrder('user-1', 'SAVE10', 'order-1', ['article-3'], 'EUR'),
      ).rejects.toThrow(PROMOTION_INVALID_CODE_MESSAGE);
      expect(promotionRedemptionsRepository.create).not.toHaveBeenCalled();
      expect(notifications.publishPromotionRedemptionCreated).not.toHaveBeenCalled();
    });

    it('maps article order redemptions with the order number and no subscription', async () => {
      subscriptionsRepository.findById.mockClear();

      const mapped = await withNotifications.mapRedemptionEntity({
        id: 'red-9',
        codeSnapshot: 'SAVE10',
        subscriptionId: null,
        articleOrderId: 'order-1',
        articleOrder: { orderNumber: 'ORD-2026-00001' },
        articleIds: ['article-1'],
        redemptionContext: PromotionRedemptionContext.NEW,
        status: PromotionRedemptionStatus.ACTIVE,
        redeemedAt: new Date('2026-01-01T00:00:00Z'),
        benefitStartsAt: new Date('2026-01-01T00:00:00Z'),
        remainingAmountNet: 10,
        currency: 'EUR',
        promotion: basePromotion,
      } as never);

      expect(subscriptionsRepository.findById).not.toHaveBeenCalled();
      expect(mapped).toEqual(
        expect.objectContaining({
          subscriptionId: null,
          subscriptionNumber: undefined,
          articleOrderId: 'order-1',
          articleOrderNumber: 'ORD-2026-00001',
          articleIds: ['article-1'],
        }),
      );
    });
  });
});
