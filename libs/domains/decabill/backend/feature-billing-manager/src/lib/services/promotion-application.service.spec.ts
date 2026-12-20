import { PromotionAdvantageType, PromotionRedemptionStatus } from '../constants/promotion.constants';
import { TaxCategory } from '../constants/tax-category.constants';

import { CurrencyPriceUnavailableException } from './currency-pricing.service';
import { PromotionApplicationService } from './promotion-application.service';

describe('PromotionApplicationService', () => {
  const promotionRedemptionsRepository = {
    findActiveBySubscription: jest.fn(),
    findActiveByArticleOrder: jest.fn(),
    findByIdOrThrow: jest.fn(),
    update: jest.fn(),
  };
  const invoicePromotionApplicationsRepository = {
    findByInvoiceId: jest.fn(),
  };
  const service = new PromotionApplicationService(
    promotionRedemptionsRepository as never,
    invoicePromotionApplicationsRepository as never,
  );

  beforeEach(() => {
    jest.resetAllMocks();
  });

  function buildRedemption(overrides: Record<string, unknown> = {}) {
    return {
      id: 'red-1',
      codeSnapshot: 'PROMO10',
      remainingBillingPeriods: 1,
      remainingAmountNet: null,
      benefitStartsAt: new Date('2026-01-01T00:00:00Z'),
      benefitEndsAt: new Date('2026-01-31T00:00:00Z'),
      status: PromotionRedemptionStatus.ACTIVE,
      subscription: { planId: 'plan-1' },
      promotion: {
        isActive: true,
        advantageType: PromotionAdvantageType.FREE_DAYS,
        advantageConfig: { days: 30 },
        applicablePlanIds: ['plan-1'],
      },
      ...overrides,
    };
  }

  it('skips inactive promotions and ineligible plans', async () => {
    promotionRedemptionsRepository.findActiveBySubscription.mockResolvedValue([
      buildRedemption({ promotion: { isActive: false, advantageType: PromotionAdvantageType.FIXED_AMOUNT_NET } }),
      buildRedemption({ subscription: { planId: 'other-plan' } }),
    ]);

    const result = await service.calculatePromotions({
      userId: 'user-1',
      subscriptionId: 'sub-1',
      chargeLines: [{ description: 'Charge', quantity: 1, unitPriceNet: 100, taxCategory: TaxCategory.STANDARD }],
      defaultTaxCategory: TaxCategory.STANDARD,
    });

    expect(result.discountLines).toHaveLength(0);
    expect(result.adjustedSubtotalNet).toBe(100);
  });

  it('applies prorated free-days discount for overlapping charge period', async () => {
    promotionRedemptionsRepository.findActiveBySubscription.mockResolvedValue([buildRedemption()]);

    const result = await service.calculatePromotions({
      userId: 'user-1',
      subscriptionId: 'sub-1',
      chargeLines: [{ description: 'Charge', quantity: 1, unitPriceNet: 100, taxCategory: TaxCategory.STANDARD }],
      defaultTaxCategory: TaxCategory.STANDARD,
      chargePeriod: {
        start: new Date('2026-01-01T00:00:00Z'),
        end: new Date('2026-02-01T00:00:00Z'),
      },
      subscriptionChargeNet: 90,
    });

    expect(result.discountLines).toHaveLength(1);
    expect(result.discountLines[0].unitPriceNet).toBeLessThan(0);
    expect(result.adjustedSubtotalNet).toBeLessThan(100);
  });

  it('waives only subscription base for free billing periods when usage is included', async () => {
    promotionRedemptionsRepository.findActiveBySubscription.mockResolvedValue([
      buildRedemption({
        remainingBillingPeriods: 2,
        promotion: {
          isActive: true,
          advantageType: PromotionAdvantageType.FREE_BILLING_PERIODS,
          applicablePlanIds: ['plan-1'],
        },
      }),
    ]);

    const result = await service.calculatePromotions({
      userId: 'user-1',
      subscriptionId: 'sub-1',
      chargeLines: [{ description: 'Charge', quantity: 1, unitPriceNet: 120, taxCategory: TaxCategory.STANDARD }],
      defaultTaxCategory: TaxCategory.STANDARD,
      subscriptionChargeNet: 90,
    });

    expect(result.applications[0].amountAppliedNet).toBe(90);
    expect(result.adjustedSubtotalNet).toBe(30);
    expect(result.redemptionUpdates[0]).toEqual(
      expect.objectContaining({ remainingBillingPeriods: 1, status: PromotionRedemptionStatus.ACTIVE }),
    );
  });

  it('applies fixed amount credit redemption', async () => {
    promotionRedemptionsRepository.findActiveBySubscription.mockResolvedValue([
      buildRedemption({
        remainingAmountNet: 25,
        promotion: {
          isActive: true,
          advantageType: PromotionAdvantageType.FIXED_AMOUNT_NET,
          applicablePlanIds: ['plan-1'],
          advantageConfig: { amountNet: 25 },
        },
      }),
    ]);

    const result = await service.calculatePromotions({
      userId: 'user-1',
      subscriptionId: 'sub-1',
      chargeLines: [{ description: 'Charge', quantity: 1, unitPriceNet: 40, taxCategory: TaxCategory.STANDARD }],
      defaultTaxCategory: TaxCategory.STANDARD,
    });

    expect(result.applications[0].amountAppliedNet).toBe(25);
    expect(result.adjustedSubtotalNet).toBe(15);
    expect(result.redemptionUpdates[0]).toEqual(
      expect.objectContaining({ remainingAmountNet: 0, status: PromotionRedemptionStatus.EXHAUSTED }),
    );
  });

  it('captures rollback snapshots and restores previous redemption state', async () => {
    promotionRedemptionsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'red-1',
      remainingBillingPeriods: 2,
      remainingAmountNet: 50,
      status: PromotionRedemptionStatus.ACTIVE,
    });

    const rollbacks = await service.commitRedemptionUpdatesWithRollback([
      { redemptionId: 'red-1', remainingBillingPeriods: 1, status: PromotionRedemptionStatus.ACTIVE },
    ]);

    expect(rollbacks).toEqual([
      {
        redemptionId: 'red-1',
        previousRemainingBillingPeriods: 2,
        previousRemainingAmountNet: 50,
        previousStatus: PromotionRedemptionStatus.ACTIVE,
      },
    ]);

    await service.rollbackRedemptionUpdates(rollbacks);

    expect(promotionRedemptionsRepository.update).toHaveBeenLastCalledWith('red-1', {
      remainingBillingPeriods: 2,
      remainingAmountNet: 50,
      status: PromotionRedemptionStatus.ACTIVE,
    });
  });

  it('reverts promotion balances when invoice is voided', async () => {
    invoicePromotionApplicationsRepository.findByInvoiceId.mockResolvedValue([
      {
        amountAppliedNet: 25,
        periodsConsumed: 1,
        redemption: {
          id: 'red-1',
          remainingBillingPeriods: 0,
          remainingAmountNet: 0,
          status: PromotionRedemptionStatus.EXHAUSTED,
        },
      },
    ]);

    await service.revertPromotionApplicationsForInvoice('inv-1');

    expect(promotionRedemptionsRepository.update).toHaveBeenCalledWith(
      'red-1',
      expect.objectContaining({
        remainingBillingPeriods: 1,
        remainingAmountNet: 25,
        status: PromotionRedemptionStatus.ACTIVE,
      }),
    );
  });

  describe('fixed-amount credit currency', () => {
    const chargeLines = [{ description: 'Charge', quantity: 1, unitPriceNet: 100, taxCategory: TaxCategory.STANDARD }];
    const fixed = (overrides: Record<string, unknown> = {}) =>
      buildRedemption({
        remainingAmountNet: '30.0000',
        remainingBillingPeriods: null,
        promotion: {
          isActive: true,
          advantageType: PromotionAdvantageType.FIXED_AMOUNT_NET,
          advantageConfig: { amountNet: 30 },
          applicablePlanIds: null,
        },
        ...overrides,
      });

    it('EUR credit on an EUR subscription is applied as before (no currency anywhere = EUR)', async () => {
      promotionRedemptionsRepository.findActiveBySubscription.mockResolvedValue([fixed()]);

      const result = await service.calculatePromotions({
        userId: 'user-1',
        subscriptionId: 'sub-1',
        chargeLines,
        defaultTaxCategory: TaxCategory.STANDARD,
      });

      expect(result.applications).toEqual([expect.objectContaining({ amountAppliedNet: 30 })]);
      expect(result.adjustedSubtotalNet).toBe(70);
    });

    it('uses credit in the currency it was redeemed in (charge currency from the subscription)', async () => {
      promotionRedemptionsRepository.findActiveBySubscription.mockResolvedValue([
        fixed({ currency: 'USD', subscription: { planId: 'plan-1', currency: 'USD' } }),
      ]);

      const result = await service.calculatePromotions({
        userId: 'user-1',
        subscriptionId: 'sub-1',
        chargeLines,
        defaultTaxCategory: TaxCategory.STANDARD,
      });

      expect(result.adjustedSubtotalNet).toBe(70);
    });

    it('never applies credit to a charge in another currency', async () => {
      promotionRedemptionsRepository.findActiveBySubscription.mockResolvedValue([
        fixed({ currency: 'USD', subscription: { planId: 'plan-1', currency: 'USD' } }),
      ]);

      const result = await service.calculatePromotions({
        userId: 'user-1',
        subscriptionId: 'sub-1',
        chargeLines,
        defaultTaxCategory: TaxCategory.STANDARD,
        currency: 'EUR',
      });

      expect(result.applications).toHaveLength(0);
      expect(result.redemptionUpdates).toHaveLength(0);
      expect(result.adjustedSubtotalNet).toBe(100);
    });

    it('free days are applied regardless of the redemption currency (they scale with the charge)', async () => {
      promotionRedemptionsRepository.findActiveBySubscription.mockResolvedValue([
        buildRedemption({ currency: 'USD', remainingBillingPeriods: null }),
      ]);

      const result = await service.calculatePromotions({
        userId: 'user-1',
        subscriptionId: 'sub-1',
        chargeLines,
        defaultTaxCategory: TaxCategory.STANDARD,
        chargePeriod: { start: new Date('2026-01-01T00:00:00Z'), end: new Date('2026-01-31T00:00:00Z') },
        currency: 'EUR',
      });

      expect(result.applications).toEqual([expect.objectContaining({ amountAppliedNet: 100 })]);
    });
  });

  describe('percentage', () => {
    const chargeLines = [{ description: 'Charge', quantity: 1, unitPriceNet: 100, taxCategory: TaxCategory.STANDARD }];
    const percentage = (config: Record<string, unknown>, overrides: Record<string, unknown> = {}) =>
      buildRedemption({
        remainingBillingPeriods: null,
        redeemedAt: new Date('2026-01-01T00:00:00Z'),
        promotion: {
          isActive: true,
          advantageType: PromotionAdvantageType.PERCENTAGE,
          advantageConfig: config,
          applicablePlanIds: null,
        },
        ...overrides,
      });

    it('takes the percent of the period charge and counts down limited periods', async () => {
      promotionRedemptionsRepository.findActiveBySubscription.mockResolvedValue([
        percentage({ percent: 20, billingPeriods: 2 }, { remainingBillingPeriods: 1 }),
      ]);

      const result = await service.calculatePromotions({
        userId: 'user-1',
        subscriptionId: 'sub-1',
        chargeLines,
        defaultTaxCategory: TaxCategory.STANDARD,
        subscriptionChargeNet: 80,
      });

      expect(result.applications).toEqual([
        expect.objectContaining({
          amountAppliedNet: 16,
          periodsConsumed: 1,
          description: 'Promotion PROMO10 (20% discount)',
        }),
      ]);
      expect(result.redemptionUpdates).toEqual([
        { redemptionId: 'red-1', remainingBillingPeriods: 0, status: PromotionRedemptionStatus.EXHAUSTED },
      ]);
      expect(result.adjustedSubtotalNet).toBe(84);
    });

    it('describes the discount in the language of the invoice', async () => {
      promotionRedemptionsRepository.findActiveBySubscription.mockResolvedValue([
        percentage({ percent: 12.5, billingPeriods: 2 }, { remainingBillingPeriods: 2 }),
      ]);

      const result = await service.calculatePromotions({
        userId: 'user-1',
        subscriptionId: 'sub-1',
        chargeLines,
        defaultTaxCategory: TaxCategory.STANDARD,
        subscriptionChargeNet: 80,
        language: 'de',
      });

      expect(result.applications[0].description).toBe('Aktion PROMO10 (12,5 % Rabatt)');
      expect(result.discountLines[0].description).toBe('Aktion PROMO10 (12,5 % Rabatt)');
    });

    it('lifetime discounts keep no period counter and respect the EUR cap', async () => {
      promotionRedemptionsRepository.findActiveBySubscription.mockResolvedValue([
        percentage({ percent: 50, maxDiscountNet: 30 }),
      ]);

      const result = await service.calculatePromotions({
        userId: 'user-1',
        subscriptionId: 'sub-1',
        chargeLines,
        defaultTaxCategory: TaxCategory.STANDARD,
      });

      expect(result.applications).toEqual([expect.objectContaining({ amountAppliedNet: 30 })]);
      expect(result.redemptionUpdates).toHaveLength(0);
    });

    it('exhausts limited discounts without periods left', async () => {
      promotionRedemptionsRepository.findActiveBySubscription.mockResolvedValue([
        percentage({ percent: 20, billingPeriods: 1 }, { remainingBillingPeriods: 0 }),
      ]);

      const result = await service.calculatePromotions({
        userId: 'user-1',
        subscriptionId: 'sub-1',
        chargeLines,
        defaultTaxCategory: TaxCategory.STANDARD,
      });

      expect(result.applications).toHaveLength(0);
      expect(result.redemptionUpdates).toEqual([
        { redemptionId: 'red-1', status: PromotionRedemptionStatus.EXHAUSTED },
      ]);
    });

    it('converts the cap into the charge currency at the rate of the redemption day', async () => {
      const currencyPricing = { deriveFromEur: jest.fn().mockResolvedValue({ amount: 33, currency: 'USD' }) };
      const multi = new PromotionApplicationService(
        promotionRedemptionsRepository as never,
        invoicePromotionApplicationsRepository as never,
        currencyPricing as never,
      );

      promotionRedemptionsRepository.findActiveBySubscription.mockResolvedValue([
        percentage(
          { percent: 50, maxDiscountNet: 30 },
          { currency: 'USD', subscription: { planId: 'plan-1', currency: 'USD' } },
        ),
      ]);

      const result = await multi.calculatePromotions({
        userId: 'user-1',
        subscriptionId: 'sub-1',
        chargeLines,
        defaultTaxCategory: TaxCategory.STANDARD,
      });

      expect(currencyPricing.deriveFromEur).toHaveBeenCalledWith(30, 'USD', {
        date: new Date('2026-01-01T00:00:00Z'),
      });
      expect(result.applications).toEqual([expect.objectContaining({ amountAppliedNet: 33 })]);

      currencyPricing.deriveFromEur.mockRejectedValue(new CurrencyPriceUnavailableException('USD', '2026-01-01'));

      const skipped = await multi.calculatePromotions({
        userId: 'user-1',
        subscriptionId: 'sub-1',
        chargeLines,
        defaultTaxCategory: TaxCategory.STANDARD,
      });

      expect(skipped.applications).toHaveLength(0);
      expect(skipped.redemptionUpdates).toHaveLength(0);
    });

    it('gives nothing back on void for lifetime discounts', async () => {
      invoicePromotionApplicationsRepository.findByInvoiceId.mockResolvedValue([
        {
          amountAppliedNet: 20,
          periodsConsumed: 1,
          redemption: {
            id: 'red-1',
            remainingBillingPeriods: null,
            remainingAmountNet: null,
            status: PromotionRedemptionStatus.ACTIVE,
            promotion: { advantageType: PromotionAdvantageType.PERCENTAGE },
          },
        },
      ]);

      await service.revertPromotionApplicationsForInvoice('inv-1');

      expect(promotionRedemptionsRepository.update).not.toHaveBeenCalled();
    });
  });

  describe('article orders', () => {
    const lines = [
      { articleId: 'a1', lineNet: 60, taxCategory: TaxCategory.STANDARD },
      { articleId: 'a2', lineNet: 40, taxCategory: TaxCategory.REDUCED },
      { articleId: 'a3', lineNet: 100, taxCategory: TaxCategory.STANDARD },
    ];
    const redemption = (promotion: Record<string, unknown>, overrides: Record<string, unknown> = {}) => ({
      id: 'red-a',
      codeSnapshot: 'SHOP',
      articleOrderId: 'order-1',
      articleIds: ['a1', 'a2'],
      currency: 'EUR',
      remainingAmountNet: null,
      status: PromotionRedemptionStatus.ACTIVE,
      redeemedAt: new Date('2026-01-01T00:00:00Z'),
      promotion: { isActive: true, ...promotion },
      ...overrides,
    });
    const calculate = () =>
      service.calculateArticleOrderPromotions({ articleOrderId: 'order-1', currency: 'EUR', lines });

    it('splits a fixed credit across the covered lines per tax category and uses it up', async () => {
      promotionRedemptionsRepository.findActiveByArticleOrder.mockResolvedValue([
        redemption(
          { advantageType: PromotionAdvantageType.FIXED_AMOUNT_NET, advantageConfig: { amountNet: 10 } },
          { remainingAmountNet: '10.0000' },
        ),
      ]);

      const result = await calculate();

      expect(result.discountLines).toEqual([
        { description: 'Promotion SHOP (credit)', quantity: 1, unitPriceNet: -6, taxCategory: TaxCategory.STANDARD },
        { description: 'Promotion SHOP (credit)', quantity: 1, unitPriceNet: -4, taxCategory: TaxCategory.REDUCED },
      ]);
      expect(result.applications).toEqual([
        expect.objectContaining({ redemptionId: 'red-a', amountAppliedNet: 10, periodsConsumed: 0 }),
      ]);
      expect(result.redemptionUpdates).toEqual([
        { redemptionId: 'red-a', remainingAmountNet: 0, status: PromotionRedemptionStatus.EXHAUSTED },
      ]);
    });

    it('caps a fixed credit at the covered lines', async () => {
      promotionRedemptionsRepository.findActiveByArticleOrder.mockResolvedValue([
        redemption(
          { advantageType: PromotionAdvantageType.FIXED_AMOUNT_NET, advantageConfig: { amountNet: 500 } },
          { remainingAmountNet: 500 },
        ),
      ]);

      const result = await calculate();

      expect(result.applications[0]?.amountAppliedNet).toBe(100);
      expect(result.redemptionUpdates[0]).toEqual(expect.objectContaining({ remainingAmountNet: 400 }));
    });

    it('takes the percent of the covered lines, capped per invoice', async () => {
      promotionRedemptionsRepository.findActiveByArticleOrder.mockResolvedValue([
        redemption({
          advantageType: PromotionAdvantageType.PERCENTAGE,
          advantageConfig: { percent: 10, maxDiscountNet: 5 },
        }),
      ]);

      const result = await calculate();

      expect(result.discountLines.map((line) => line.unitPriceNet)).toEqual([-3, -2]);
      expect(result.discountLines[0]?.description).toBe('Promotion SHOP (10% discount)');
      expect(result.redemptionUpdates).toEqual([
        { redemptionId: 'red-a', status: PromotionRedemptionStatus.EXHAUSTED },
      ]);
    });

    it('skips redemptions in another currency and inactive promotions', async () => {
      promotionRedemptionsRepository.findActiveByArticleOrder.mockResolvedValue([
        redemption(
          { advantageType: PromotionAdvantageType.FIXED_AMOUNT_NET, advantageConfig: { amountNet: 10 } },
          { currency: 'USD', remainingAmountNet: 10 },
        ),
        redemption({
          advantageType: PromotionAdvantageType.PERCENTAGE,
          advantageConfig: { percent: 10 },
          isActive: false,
        }),
      ]);

      const result = await calculate();

      expect(result).toEqual({ discountLines: [], applications: [], redemptionUpdates: [] });
    });

    it('reactivates the one-time discount when the invoice is voided', async () => {
      invoicePromotionApplicationsRepository.findByInvoiceId.mockResolvedValue([
        {
          amountAppliedNet: 7,
          periodsConsumed: 0,
          redemption: {
            id: 'red-a',
            articleOrderId: 'order-1',
            remainingAmountNet: null,
            remainingBillingPeriods: null,
            status: PromotionRedemptionStatus.EXHAUSTED,
            promotion: { advantageType: PromotionAdvantageType.PERCENTAGE },
          },
        },
      ]);

      await service.revertPromotionApplicationsForInvoice('inv-1');

      expect(promotionRedemptionsRepository.update).toHaveBeenCalledWith('red-a', {
        status: PromotionRedemptionStatus.ACTIVE,
      });
    });
  });
});
