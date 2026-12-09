import { BadRequestException } from '@nestjs/common';

import {
  PromotionAdvantageType,
  PromotionProductScope,
  PromotionSubscriptionEligibility,
  type PromotionAdvantageConfig,
} from '../constants/promotion.constants';
import type { CreateAdminPromotionDto } from '../dto/promotion.dto';

import { PromotionAdminService } from './promotion-admin.service';

describe('PromotionAdminService (currency amounts)', () => {
  const promotionsRepository = { findAll: jest.fn(), create: jest.fn(), update: jest.fn(), findByIdOrThrow: jest.fn() };
  const promotionRedemptionsRepository = { countByPromotion: jest.fn() };
  const servicePlansRepository = { findByIdOrThrow: jest.fn(), findById: jest.fn() };
  const inventoryArticlesRepository = { findByIds: jest.fn() };
  const views = {
    forTargets: jest.fn(),
    validateInput: jest.fn(),
    save: jest.fn(),
    deleteForTargets: jest.fn(),
  };
  const service = new PromotionAdminService(
    promotionsRepository as never,
    promotionRedemptionsRepository as never,
    servicePlansRepository as never,
    {} as never,
    views as never,
    inventoryArticlesRepository as never,
  );
  const entity = (advantageType: PromotionAdvantageType, advantageConfig: PromotionAdvantageConfig) => ({
    id: 'promo-1',
    code: 'SAVE10',
    name: 'Save 10',
    redeemableFrom: new Date('2026-01-01T00:00:00Z'),
    redeemableTo: new Date('2027-01-01T00:00:00Z'),
    maxPerUserRedemptions: 1,
    isActive: true,
    advantageType,
    advantageConfig,
    applicablePlanIds: null,
    subscriptionEligibility: PromotionSubscriptionEligibility.BOTH,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
  });
  const dto = (overrides: Partial<CreateAdminPromotionDto> = {}): CreateAdminPromotionDto => ({
    code: 'SAVE10',
    name: 'Save 10',
    redeemableFrom: '2026-01-01T00:00:00Z',
    redeemableTo: '2027-01-01T00:00:00Z',
    maxPerUserRedemptions: 1,
    isActive: true,
    advantageType: PromotionAdvantageType.FIXED_AMOUNT_NET,
    advantageConfig: { amountNet: 10 },
    subscriptionEligibility: PromotionSubscriptionEligibility.BOTH,
    ...overrides,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    promotionRedemptionsRepository.countByPromotion.mockResolvedValue(0);
    views.forTargets.mockResolvedValue(new Map());
    views.validateInput.mockImplementation((_type: unknown, prices: unknown) => prices ?? []);
    views.save.mockResolvedValue(undefined);
    views.deleteForTargets.mockResolvedValue(undefined);
    inventoryArticlesRepository.findByIds.mockImplementation(async (ids: string[]) =>
      ids.map((id) => ({ id, articleNumber: `ART-${id}`, name: `Article ${id}` })),
    );
    servicePlansRepository.findByIdOrThrow.mockResolvedValue({ id: 'plan-1' });
  });

  it('lists fixed amounts with their currency prices; other advantage types have no EUR amount', async () => {
    const fixed = entity(PromotionAdvantageType.FIXED_AMOUNT_NET, { amountNet: 10 });
    const days = { ...entity(PromotionAdvantageType.FREE_DAYS, { days: 7 }), id: 'promo-2' };
    const fixedViews = {
      prices: [{ currency: 'USD', amount: 12 }],
      currencyPrices: [{ currency: 'USD', amount: 12, source: 'explicit' }],
    };

    promotionsRepository.findAll.mockResolvedValue({ items: [fixed, days], total: 2 });
    views.forTargets.mockResolvedValue(new Map([['promo-1', fixedViews]]));

    const result = await service.list(10, 0);

    expect(views.forTargets).toHaveBeenCalledWith('promotion', [
      { targetId: 'promo-1', eurAmount: 10 },
      { targetId: 'promo-2', eurAmount: null },
    ]);
    expect(result.items[0]).toEqual(expect.objectContaining(fixedViews));
    expect(result.items[1]).toEqual(expect.objectContaining({ prices: [], currencyPrices: [] }));
  });

  it('create validates and saves the currency amounts of fixed-amount promotions', async () => {
    const prices = [{ currency: 'USD', amount: 12 }];

    promotionsRepository.create.mockResolvedValue(entity(PromotionAdvantageType.FIXED_AMOUNT_NET, { amountNet: 10 }));

    await service.create(dto({ prices }));

    expect(views.validateInput).toHaveBeenCalledWith('promotion', prices);
    expect(views.save).toHaveBeenCalledWith('promotion', 'promo-1', prices);
  });

  it('rejects currency amounts for free days / periods before anything is stored', async () => {
    await expect(
      service.create(
        dto({
          advantageType: PromotionAdvantageType.FREE_DAYS,
          advantageConfig: { days: 7 },
          prices: [{ currency: 'USD', amount: 1 }],
        }),
      ),
    ).rejects.toThrow(BadRequestException);
    expect(promotionsRepository.create).not.toHaveBeenCalled();
  });

  it('switching to another advantage type removes stored currency amounts', async () => {
    promotionsRepository.findByIdOrThrow.mockResolvedValue(
      entity(PromotionAdvantageType.FIXED_AMOUNT_NET, { amountNet: 5 }),
    );
    promotionsRepository.update.mockResolvedValue(entity(PromotionAdvantageType.FREE_DAYS, { days: 7 }));

    await service.update(
      'promo-1',
      dto({ advantageType: PromotionAdvantageType.FREE_DAYS, advantageConfig: { days: 7 } }),
    );

    expect(views.deleteForTargets).toHaveBeenCalledWith('promotion', ['promo-1']);
    expect(views.save).not.toHaveBeenCalled();
  });

  describe('product scopes', () => {
    const planId = '11111111-1111-4111-8111-111111111111';
    const articleId = '22222222-2222-4222-8222-222222222222';

    beforeEach(() => {
      promotionsRepository.create.mockImplementation(async (data: Record<string, unknown>) => ({
        ...entity(PromotionAdvantageType.FIXED_AMOUNT_NET, { amountNet: 10 }),
        ...data,
      }));
    });

    it('infers the plan scope of requests without one from the plan list', async () => {
      await service.create(dto());

      expect(promotionsRepository.create).toHaveBeenLastCalledWith(
        expect.objectContaining({
          planScope: PromotionProductScope.ALL,
          applicablePlanIds: null,
          articleScope: PromotionProductScope.NONE,
          applicableArticleIds: null,
        }),
      );

      await service.create(dto({ applicablePlanIds: [planId, planId] }));

      expect(promotionsRepository.create).toHaveBeenLastCalledWith(
        expect.objectContaining({ planScope: PromotionProductScope.SELECTED, applicablePlanIds: [planId] }),
      );
      expect(servicePlansRepository.findByIdOrThrow).toHaveBeenCalledWith(planId);
    });

    it('stores article scopes with existing articles and exposes them', async () => {
      const result = await service.create(
        dto({
          advantageType: PromotionAdvantageType.PERCENTAGE,
          advantageConfig: { percent: 15 },
          planScope: PromotionProductScope.NONE,
          applicablePlanIds: [planId],
          articleScope: PromotionProductScope.SELECTED,
          applicableArticleIds: [articleId],
        }),
      );

      expect(promotionsRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          planScope: PromotionProductScope.NONE,
          applicablePlanIds: null,
          articleScope: PromotionProductScope.SELECTED,
          applicableArticleIds: [articleId],
        }),
      );
      expect(result).toEqual(
        expect.objectContaining({
          planScope: PromotionProductScope.NONE,
          articleScope: PromotionProductScope.SELECTED,
          applicableArticles: [{ id: articleId, articleNumber: `ART-${articleId}`, name: `Article ${articleId}` }],
        }),
      );
    });

    it('rejects article scopes for plan-only advantage types, unknown articles and empty selections', async () => {
      await expect(
        service.create(
          dto({
            advantageType: PromotionAdvantageType.FREE_DAYS,
            advantageConfig: { days: 7 },
            articleScope: PromotionProductScope.ALL,
          }),
        ),
      ).rejects.toThrow(BadRequestException);

      inventoryArticlesRepository.findByIds.mockResolvedValueOnce([]);

      await expect(
        service.create(dto({ articleScope: PromotionProductScope.SELECTED, applicableArticleIds: [articleId] })),
      ).rejects.toThrow(BadRequestException);
      await expect(service.create(dto({ planScope: PromotionProductScope.SELECTED }))).rejects.toThrow(
        BadRequestException,
      );
      await expect(
        service.create(dto({ planScope: PromotionProductScope.NONE, articleScope: PromotionProductScope.NONE })),
      ).rejects.toThrow(BadRequestException);
      expect(promotionsRepository.create).not.toHaveBeenCalled();
    });

    it('maps stored rows without a plan scope like before', async () => {
      promotionsRepository.findByIdOrThrow.mockResolvedValue({
        ...entity(PromotionAdvantageType.FIXED_AMOUNT_NET, { amountNet: 10 }),
        applicablePlanIds: [planId],
      });
      servicePlansRepository.findById.mockResolvedValue(null);

      expect(await service.get('promo-1')).toEqual(
        expect.objectContaining({
          planScope: PromotionProductScope.SELECTED,
          articleScope: PromotionProductScope.NONE,
          applicableArticles: [],
        }),
      );
    });
  });
  describe('scope safety', () => {
    it('keeps the stored scopes when an update has no scope fields (older clients)', async () => {
      promotionsRepository.findByIdOrThrow.mockResolvedValue({
        ...entity(PromotionAdvantageType.FIXED_AMOUNT_NET, { amountNet: 5 }),
        planScope: 'none',
        applicablePlanIds: null,
        articleScope: 'all',
        applicableArticleIds: null,
      });
      promotionsRepository.update.mockResolvedValue(entity(PromotionAdvantageType.FIXED_AMOUNT_NET, { amountNet: 5 }));

      await service.update(
        'promo-1',
        dto({ advantageType: PromotionAdvantageType.FIXED_AMOUNT_NET, advantageConfig: { amountNet: 5 } }),
      );

      expect(promotionsRepository.update).toHaveBeenCalledWith(
        'promo-1',
        expect.objectContaining({ planScope: 'none', articleScope: 'all' }),
      );
    });

    it('refuses article scopes for codes of existing subscriptions only', async () => {
      await expect(
        service.create(
          dto({
            advantageType: PromotionAdvantageType.FIXED_AMOUNT_NET,
            advantageConfig: { amountNet: 5 },
            articleScope: 'all',
            subscriptionEligibility: 'existing',
          } as never),
        ),
      ).rejects.toThrow('existing subscriptions only');
    });
  });
});
