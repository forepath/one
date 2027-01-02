import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';

import { createEvents } from '../notification-services.testing';

import { PromotionsEventsService } from './promotions-events.service';

jest.mock('@forepath/shared/backend/util-http-context', () => ({
  ...jest.requireActual('@forepath/shared/backend/util-http-context'),
  getTenantIdOrDefault: jest.fn(),
}));

describe('PromotionsEventsService', () => {
  const getTenantIdOrDefaultMock = getTenantIdOrDefault as jest.MockedFunction<typeof getTenantIdOrDefault>;

  beforeEach(() => {
    getTenantIdOrDefaultMock.mockReturnValue('tenant-a');
  });

  describe('catalog, promotion, draft and master data events (allowlist payloads)', () => {
    let dispatcher: { publish: jest.Mock };
    let publisher: PromotionsEventsService;
    const last = () => {
      const calls = (dispatcher.publish as jest.Mock).mock.calls;

      return calls[calls.length - 1][0];
    };

    beforeEach(() => {
      dispatcher = { publish: jest.fn() };
      publisher = new PromotionsEventsService(createEvents(dispatcher));
    });

    it('publishes promotions and redemptions without description or advantage config', () => {
      publisher.publishPromotion('promotion.deactivated', {
        id: 'promo-1',
        code: 'SPRING',
        name: 'Spring sale',
        description: 'internal note',
        isActive: false,
        advantageType: 'percentage',
        advantageConfig: { percent: 10 },
        redeemableFrom: new Date('2026-01-01T00:00:00.000Z'),
        redeemableTo: new Date('2026-02-01T00:00:00.000Z'),
        maxTotalRedemptions: 10,
        maxPerUserRedemptions: 1,
        applicablePlanIds: ['plan-1'],
        subscriptionEligibility: 'both',
      } as never);

      expect(last().type).toBe('promotion.deactivated');
      expect(Object.keys(last().data).sort()).toEqual(
        [
          'advantageType',
          'applicableArticleIds',
          'applicablePlanIds',
          'articleScope',
          'code',
          'id',
          'isActive',
          'maxPerUserRedemptions',
          'maxTotalRedemptions',
          'planScope',
          'redeemableFrom',
          'redeemableTo',
          'subscriptionEligibility',
        ].sort(),
      );
      expect(last().data.redeemableFrom).toBe('2026-01-01T00:00:00.000Z');

      publisher.publishPromotionRedemptionCreated({
        promotionId: 'promo-1',
        redemptionId: 'red-1',
        subscriptionId: 'sub-1',
        code: 'SPRING',
        userId: 'user-1',
        currency: 'EUR',
      });

      expect(last()).toEqual(
        expect.objectContaining({
          type: 'promotion.redemption.created',
          clientId: 'user-1',
          data: {
            promotionId: 'promo-1',
            redemptionId: 'red-1',
            subscriptionId: 'sub-1',
            articleOrderId: null,
            code: 'SPRING',
            userId: 'user-1',
            currency: 'EUR',
          },
        }),
      );

      publisher.publishPromotionRedemptionCreated({
        promotionId: 'promo-1',
        redemptionId: 'red-2',
        subscriptionId: null,
        articleOrderId: 'order-1',
        code: 'SPRING',
        userId: 'user-1',
        currency: 'EUR',
      });

      expect(last().data).toEqual(
        expect.objectContaining({ redemptionId: 'red-2', subscriptionId: null, articleOrderId: 'order-1' }),
      );
    });
  });
});
