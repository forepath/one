import { PromotionRedemptionContext } from '../constants/promotion.constants';

import { PromotionsController } from './promotions.controller';

describe('PromotionsController', () => {
  const redemptions = { validate: jest.fn(), redeem: jest.fn(), listForUser: jest.fn(), listActiveForUser: jest.fn() };
  const controller = new PromotionsController(redemptions as never);
  const request = { user: { id: 'user-1', roles: ['user'] } } as never;

  beforeEach(() => jest.clearAllMocks());

  it('always acts for the signed-in customer', async () => {
    const code = { code: 'SAVE10', redemptionContext: PromotionRedemptionContext.EXISTING, subscriptionId: 'sub-1' };

    await controller.validate(code, request);
    expect(redemptions.validate).toHaveBeenCalledWith('user-1', 'SAVE10', 'existing', {
      subscriptionId: 'sub-1',
      planId: undefined,
    });
    await controller.redeem({ ...code, currency: 'USD', userId: 'user-2' } as never, request);
    expect(redemptions.redeem).toHaveBeenCalledWith('user-1', 'SAVE10', 'sub-1', 'existing', {
      benefitStartsAt: undefined,
      currency: 'USD',
    });
    await controller.listRedemptions(request);
    expect(redemptions.listForUser).toHaveBeenCalledWith('user-1', 10, 0, undefined);
    await controller.listActive(request, 5, 10, 'x');
    expect(redemptions.listActiveForUser).toHaveBeenCalledWith('user-1', 5, 10, 'x');
  });
});
