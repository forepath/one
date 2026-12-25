import { BadRequestException } from '@nestjs/common';

import {
  PROMOTION_INVALID_CODE_MESSAGE,
  PromotionRedemptionContext,
  PromotionSubscriptionEligibility,
} from '../constants/promotion.constants';
import { PromotionAdvantageType, PromotionProductScope } from '../constants/promotion.constants';
import { SubscriptionStatus } from '../entities/subscription.entity';

import { PromotionValidationService } from './promotion-validation.service';

describe('PromotionValidationService', () => {
  const promotionsRepository = {
    findByCode: jest.fn(),
  };
  const promotionRedemptionsRepository = {
    countByPromotion: jest.fn(),
    countByPromotionAndUser: jest.fn(),
  };
  const subscriptionsRepository = {
    findByIdOrThrow: jest.fn(),
  };
  const servicePlansRepository = {
    findByIdOrThrow: jest.fn(),
  };
  const auditLog = { log: jest.fn() };
  let service: PromotionValidationService;
  const basePromotion = {
    id: 'promo-1',
    code: 'SAVE10',
    isActive: true,
    redeemableFrom: new Date('2020-01-01'),
    redeemableTo: new Date('2099-01-01'),
    maxTotalRedemptions: 100,
    maxPerUserRedemptions: 1,
    subscriptionEligibility: PromotionSubscriptionEligibility.BOTH,
    applicablePlanIds: null,
    advantageType: PromotionAdvantageType.FIXED_AMOUNT_NET,
    advantageConfig: { amountNet: 10 },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new PromotionValidationService(
      promotionsRepository as never,
      promotionRedemptionsRepository as never,
      subscriptionsRepository as never,
      servicePlansRepository as never,
      auditLog as never,
    );
    promotionRedemptionsRepository.countByPromotion.mockResolvedValue(0);
    promotionRedemptionsRepository.countByPromotionAndUser.mockResolvedValue(0);
    promotionsRepository.findByCode.mockResolvedValue(basePromotion);
    servicePlansRepository.findByIdOrThrow.mockResolvedValue({ id: 'plan-1' });
  });

  it('rejects existing-only promotion for new checkout context', async () => {
    promotionsRepository.findByCode.mockResolvedValue({
      ...basePromotion,
      subscriptionEligibility: PromotionSubscriptionEligibility.EXISTING,
    });

    await expect(
      service.validatePromotion({
        userId: 'user-1',
        code: 'SAVE10',
        redemptionContext: PromotionRedemptionContext.NEW,
        planId: 'plan-1',
      }),
    ).rejects.toThrow(new BadRequestException(PROMOTION_INVALID_CODE_MESSAGE));
  });

  it('accepts new checkout validation with planId', async () => {
    const result = await service.validatePromotion({
      userId: 'user-1',
      code: 'SAVE10',
      redemptionContext: PromotionRedemptionContext.NEW,
      planId: 'plan-1',
    });

    expect(result.promotion.id).toBe('promo-1');
    expect(result.target.planId).toBe('plan-1');
  });

  it('rejects when subscription is not active for existing context', async () => {
    subscriptionsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: SubscriptionStatus.CANCELED,
    });

    await expect(
      service.validatePromotion({
        userId: 'user-1',
        code: 'SAVE10',
        redemptionContext: PromotionRedemptionContext.EXISTING,
        subscriptionId: 'sub-1',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects inactive and expired promotions', async () => {
    promotionsRepository.findByCode.mockResolvedValue({ ...basePromotion, isActive: false });

    await expect(
      service.validatePromotion({
        userId: 'user-1',
        code: 'SAVE10',
        redemptionContext: PromotionRedemptionContext.NEW,
        planId: 'plan-1',
      }),
    ).rejects.toThrow(BadRequestException);

    promotionsRepository.findByCode.mockResolvedValue({
      ...basePromotion,
      redeemableTo: new Date('2020-01-02'),
    });

    await expect(
      service.validatePromotion({
        userId: 'user-1',
        code: 'SAVE10',
        redemptionContext: PromotionRedemptionContext.NEW,
        planId: 'plan-1',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects ineligible plans and exhausted usage limits', async () => {
    promotionsRepository.findByCode.mockResolvedValue({
      ...basePromotion,
      applicablePlanIds: ['plan-2'],
    });

    await expect(
      service.validatePromotion({
        userId: 'user-1',
        code: 'SAVE10',
        redemptionContext: PromotionRedemptionContext.NEW,
        planId: 'plan-1',
      }),
    ).rejects.toThrow(BadRequestException);

    promotionsRepository.findByCode.mockResolvedValue(basePromotion);
    promotionRedemptionsRepository.countByPromotionAndUser.mockResolvedValue(1);

    await expect(
      service.validatePromotion({
        userId: 'user-1',
        code: 'SAVE10',
        redemptionContext: PromotionRedemptionContext.NEW,
        planId: 'plan-1',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects when total redemption limit is reached', async () => {
    promotionsRepository.findByCode.mockResolvedValue({
      ...basePromotion,
      maxTotalRedemptions: 1,
    });
    promotionRedemptionsRepository.countByPromotion.mockResolvedValue(1);

    await expect(
      service.validatePromotion({
        userId: 'user-1',
        code: 'SAVE10',
        redemptionContext: PromotionRedemptionContext.NEW,
        planId: 'plan-1',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  describe('validateForCart', () => {
    const targets = [
      { key: 'line-plan', planId: 'plan-1' },
      { key: 'line-a1', articleId: 'article-1' },
      { key: 'line-a2', articleId: 'article-2' },
    ];

    it('returns the eligible plan and article lines and the remaining redemptions', async () => {
      promotionsRepository.findByCode.mockResolvedValue({
        ...basePromotion,
        maxTotalRedemptions: 10,
        maxPerUserRedemptions: 3,
        planScope: PromotionProductScope.ALL,
        articleScope: PromotionProductScope.SELECTED,
        applicableArticleIds: ['article-1'],
      });
      promotionRedemptionsRepository.countByPromotion.mockResolvedValue(8);
      promotionRedemptionsRepository.countByPromotionAndUser.mockResolvedValue(0);

      const result = await service.validateForCart('user-1', 'save10', targets);

      expect(result.eligibleKeys).toEqual(['line-plan', 'line-a1']);
      expect(result.remainingRedemptions).toBe(2);
    });

    it('never applies existing-only codes to cart lines (new orders), articles included', async () => {
      promotionsRepository.findByCode.mockResolvedValue({
        ...basePromotion,
        subscriptionEligibility: PromotionSubscriptionEligibility.EXISTING,
        planScope: PromotionProductScope.ALL,
        articleScope: PromotionProductScope.ALL,
      });

      await expect(service.validateForCart('user-1', 'SAVE10', targets)).rejects.toThrow(
        new BadRequestException(PROMOTION_INVALID_CODE_MESSAGE),
      );
    });

    it('rejects codes that apply to no line', async () => {
      promotionsRepository.findByCode.mockResolvedValue({
        ...basePromotion,
        planScope: PromotionProductScope.NONE,
        articleScope: PromotionProductScope.NONE,
      });

      await expect(service.validateForCart('user-1', 'SAVE10', targets)).rejects.toThrow(
        new BadRequestException(PROMOTION_INVALID_CODE_MESSAGE),
      );
      expect(auditLog.log).toHaveBeenCalledWith(
        expect.objectContaining({ context: expect.objectContaining({ reason: 'promotion.cart_not_eligible' }) }),
      );
    });

    it('rejects inactive codes and exhausted limits', async () => {
      promotionsRepository.findByCode.mockResolvedValue({ ...basePromotion, isActive: false });

      await expect(service.validateForCart('user-1', 'SAVE10', targets)).rejects.toThrow(BadRequestException);

      promotionsRepository.findByCode.mockResolvedValue(basePromotion);
      promotionRedemptionsRepository.countByPromotionAndUser.mockResolvedValue(1);

      await expect(service.validateForCart('user-1', 'SAVE10', targets)).rejects.toThrow(BadRequestException);
    });

    it('rejects unknown codes', async () => {
      promotionsRepository.findByCode.mockResolvedValue(null);

      await expect(service.validateForCart('user-1', 'NOPE', targets)).rejects.toThrow(BadRequestException);
    });
  });

  describe('who may use a code', () => {
    const validate = async (input: object) =>
      await service.validatePromotion({
        userId: 'user-1',
        code: 'save10',
        redemptionContext: PromotionRedemptionContext.NEW,
        ...input,
      } as never);
    const existing = { redemptionContext: PromotionRedemptionContext.EXISTING, subscriptionId: 'sub-1' };
    const subscription = { id: 'sub-1', userId: 'user-1', planId: 'plan-1', status: SubscriptionStatus.ACTIVE };

    beforeEach(() => subscriptionsRepository.findByIdOrThrow.mockResolvedValue(subscription));

    it('accepts the own subscription and a new order', async () => {
      await expect(validate(existing)).resolves.toMatchObject({
        target: { planId: 'plan-1', subscriptionId: 'sub-1' },
      });
      await expect(validate({ subscriptionId: 'sub-1' })).resolves.toMatchObject({ target: { planId: 'plan-1' } });
      await expect(validate({ planId: 'plan-1' })).resolves.toMatchObject({ target: { planId: 'plan-1' } });
    });

    it.each([
      ['nothing to use it for', {}, {}, {}],
      ['no subscription', { ...existing, subscriptionId: undefined }, {}, {}],
      ["another customer's subscription", existing, { userId: 'user-2' }, {}],
      ["another customer's new subscription", { subscriptionId: 'sub-1' }, { userId: 'user-2' }, {}],
      ['a cancelled subscription', existing, { status: SubscriptionStatus.CANCELED }, {}],
      ['a disabled promotion', { planId: 'plan-1' }, {}, { isActive: false }],
      ['a promotion that has not started', { planId: 'plan-1' }, {}, { redeemableFrom: new Date('2098-01-01') }],
      ['a promotion that has ended', { planId: 'plan-1' }, {}, { redeemableTo: new Date('2021-01-01') }],
      [
        'a promotion for new customers',
        existing,
        {},
        { subscriptionEligibility: PromotionSubscriptionEligibility.NEW },
      ],
      ['a promotion for other plans', { planId: 'plan-1' }, {}, { applicablePlanIds: ['plan-2'] }],
    ])('refuses %s with the same message', async (_what, input, subscriptionPatch, promotionPatch) => {
      subscriptionsRepository.findByIdOrThrow.mockResolvedValue({ ...subscription, ...subscriptionPatch });
      promotionsRepository.findByCode.mockResolvedValue({ ...basePromotion, ...promotionPatch });
      await expect(validate(input)).rejects.toThrow(PROMOTION_INVALID_CODE_MESSAGE);
    });

    it('refuses a used up code', async () => {
      promotionRedemptionsRepository.countByPromotion.mockResolvedValue(100);
      await expect(validate({ planId: 'plan-1' })).rejects.toThrow(PROMOTION_INVALID_CODE_MESSAGE);
      promotionRedemptionsRepository.countByPromotion.mockResolvedValue(0);
      promotionRedemptionsRepository.countByPromotionAndUser.mockResolvedValue(1);
      await expect(validate({ planId: 'plan-1' })).rejects.toThrow(PROMOTION_INVALID_CODE_MESSAGE);
    });
  });
});
