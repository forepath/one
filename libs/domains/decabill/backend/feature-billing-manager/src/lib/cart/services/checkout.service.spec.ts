import { BadRequestException, ConflictException } from '@nestjs/common';

import { PROMOTION_INVALID_CODE_MESSAGE } from '../../constants/promotion.constants';
import { SubscriptionStatus } from '../../entities/subscription.entity';
import { SubscriptionBackorderedException } from '../../services/subscription-backordered.exception';
import { ArticleOrderStatus } from '../../shop/constants/shop.constants';
import { EMPTY_CUSTOMER_REFERENCES } from '../../utils/customer-reference.utils';
import { CartItemKind, CheckoutComponentKind, CheckoutComponentStatus } from '../constants/cart.constants';
import type { CartItemEntity } from '../entities/cart-item.entity';
import type { CartEntity } from '../entities/cart.entity';

import { CheckoutService } from './checkout.service';

function line(partial: Partial<CartItemEntity>): CartItemEntity {
  return { cartId: 'cart-1', position: 0, addonIds: [], ...partial } as CartItemEntity;
}

describe('CheckoutService', () => {
  let cart: CartEntity;
  let claim: 'claimed' | 'busy' | 'missing';
  let carts: Record<string, jest.Mock>;
  let cartService: { mutate: jest.Mock; get: jest.Mock };
  let pricing: { build: jest.Mock };
  let dunning: { assertCustomerMayOrder: jest.Mock };
  let profiles: { isProfileComplete: jest.Mock; getByUserId: jest.Mock };
  let addresses: { resolveForOrder: jest.Mock };
  let articleOrders: { placeWithPromotions: jest.Mock };
  let articleOrdersRepository: { countUnconfirmedOrders: jest.Mock };
  let subscriptions: { createSubscription: jest.Mock };
  let promotions: { validateForCart: jest.Mock };
  let notifications: { publish: jest.Mock };
  let service: CheckoutService;
  const previewOf = (items: CartItemEntity[], overrides: Record<string, unknown> = {}) => ({
    requiresDeliveryAddress: items.some((item) => item.kind === CartItemKind.ARTICLE),
    totals: [],
    items: items.map((item) => ({
      id: item.id,
      kind: item.kind,
      state: 'ok',
      issue: null,
      article: item.kind === CartItemKind.ARTICLE ? { needsConfirmation: false } : undefined,
      plan: item.kind === CartItemKind.PLAN ? { needsConfirmation: false } : undefined,
      ...overrides,
    })),
  });

  beforeEach(() => {
    cart = {
      id: 'cart-1',
      userId: 'user-1',
      revision: 7,
      deliveryAddressId: 'addr-1',
      customerNote: 'Ring twice',
      items: [
        line({
          id: 'a1',
          kind: CartItemKind.ARTICLE,
          articleId: 'art-1',
          quantity: '2',
          position: 0,
          promotionCode: 'GOODS',
        }),
        line({ id: 'p1', kind: CartItemKind.PLAN, planId: 'plan-1', position: 1, promotionCode: 'PLAN10' }),
        line({ id: 'p2', kind: CartItemKind.PLAN, planId: 'plan-2', position: 2 }),
      ],
    } as unknown as CartEntity;
    claim = 'claimed';
    carts = {
      findByUser: jest.fn(async () => cart),
      deleteItems: jest.fn(),
      claimCheckout: jest.fn(async () => claim),
      releaseCheckout: jest.fn(async () => undefined),
      updateCart: jest.fn(),
      createCheckout: jest.fn(async (row: Record<string, unknown>) => ({
        ...row,
        id: 'checkout-1',
        createdAt: new Date(0),
      })),
    };
    cartService = {
      mutate: jest.fn(async (_userId: string, fn: (manager: unknown, c: CartEntity) => Promise<void>) => fn({}, cart)),
      get: jest.fn(async () => ({ items: [] })),
    };
    pricing = { build: jest.fn(async (_userId: string, c: CartEntity) => previewOf(c.items ?? [])) };
    dunning = { assertCustomerMayOrder: jest.fn() };
    profiles = { isProfileComplete: jest.fn(() => true), getByUserId: jest.fn() };
    addresses = { resolveForOrder: jest.fn() };
    articleOrders = {
      placeWithPromotions: jest.fn(async () => ({
        order: { id: 'order-1', orderNumber: 'ORD-2026-00001', status: ArticleOrderStatus.CONFIRMED },
        lostPromotionCodes: [],
      })),
    };
    articleOrdersRepository = { countUnconfirmedOrders: jest.fn(async () => 0) };
    subscriptions = {
      createSubscription: jest.fn(async (_userId: string, planId: string) => ({
        id: `sub-${planId}`,
        number: `S-${planId}`,
        status: SubscriptionStatus.ACTIVE,
      })),
    };
    promotions = { validateForCart: jest.fn() };
    notifications = { publish: jest.fn() };
    service = new CheckoutService(
      carts as never,
      cartService as never,
      pricing as never,
      dunning as never,
      profiles as never,
      addresses as never,
      articleOrders as never,
      articleOrdersRepository as never,
      subscriptions as never,
      promotions as never,
      notifications as never,
      { log: jest.fn() } as never,
    );
  });

  const checkout = (overrides: Record<string, unknown> = {}) =>
    service.checkout('user-1', { revision: 7, acceptLegal: true, ...overrides } as never);

  it('requires the legal acceptance', async () => {
    await expect(checkout({ acceptLegal: false })).rejects.toBeInstanceOf(BadRequestException);
    expect(carts.claimCheckout).not.toHaveBeenCalled();
  });

  it('rejects a cart that changed since it was shown', async () => {
    await expect(checkout({ revision: 6 })).rejects.toBeInstanceOf(ConflictException);
    expect(articleOrders.placeWithPromotions).not.toHaveBeenCalled();
    expect(carts.releaseCheckout).toHaveBeenCalledWith('user-1');
  });

  it('answers 409 to a parallel checkout (double submit) without waiting', async () => {
    claim = 'busy';

    await expect(checkout()).rejects.toThrow('already running');
    expect(carts.findByUser).not.toHaveBeenCalled();
    expect(carts.releaseCheckout).not.toHaveBeenCalled();
  });

  it('checks the order scopes of tokens on the lines read under the claim', async () => {
    const caller = { isApiKeyAuth: false, userId: 'user-1', amr: ['pat'], scopes: ['cart:write', 'orders:write'] };

    await expect(service.checkout('user-1', { revision: 7, acceptLegal: true } as never, caller)).rejects.toThrow(
      'subscriptions:write',
    );
    expect(articleOrders.placeWithPromotions).not.toHaveBeenCalled();
    expect(carts.releaseCheckout).toHaveBeenCalled();
  });

  it('runs the dunning gate and blocks lines that cannot be ordered before writing anything', async () => {
    pricing.build.mockResolvedValueOnce(previewOf(cart.items!, { state: 'unavailable', issue: 'Out of stock' }));

    await expect(checkout()).rejects.toThrow('cannot be ordered');
    expect(dunning.assertCustomerMayOrder).toHaveBeenCalledWith('user-1');
    expect(articleOrders.placeWithPromotions).not.toHaveBeenCalled();
    expect(subscriptions.createSubscription).not.toHaveBeenCalled();
  });

  it('counts every new component that waits for confirmation against the cap', async () => {
    pricing.build.mockResolvedValueOnce(
      previewOf(cart.items!, { article: { needsConfirmation: true }, plan: { needsConfirmation: true } }),
    );
    articleOrdersRepository.countUnconfirmedOrders.mockResolvedValue(3);

    await expect(checkout()).rejects.toThrow('wait for confirmation');
  });

  it('places one article order and one subscription per plan line with the shared address and the backorder rule', async () => {
    const result = await checkout({ termsUrl: 'https://example.com/terms' });

    expect(articleOrders.placeWithPromotions).toHaveBeenCalledWith(
      'user-1',
      {
        lines: [{ articleId: 'art-1', quantity: 2 }],
        deliveryAddressId: 'addr-1',
        autoBackorder: true,
        customerNote: 'Ring twice',
      },
      [{ code: 'GOODS', articleIds: ['art-1'] }],
    );
    expect(subscriptions.createSubscription).toHaveBeenCalledWith(
      'user-1',
      'plan-1',
      undefined,
      true,
      'PLAN10',
      undefined,
      [],
      undefined,
      'addr-1',
      EMPTY_CUSTOMER_REFERENCES,
    );
    expect(result.components.map((component) => [component.kind, component.status])).toEqual([
      [CheckoutComponentKind.ARTICLE_ORDER, CheckoutComponentStatus.PLACED],
      [CheckoutComponentKind.SUBSCRIPTION, CheckoutComponentStatus.PLACED],
      [CheckoutComponentKind.SUBSCRIPTION, CheckoutComponentStatus.PLACED],
    ]);
    // Each component leaves the cart right after it was placed (with the duringCheckout bypass).
    expect(carts.deleteItems.mock.calls.map((call) => call[2])).toEqual([['a1'], ['p1'], ['p2']]);
    expect(cartService.mutate).toHaveBeenCalledWith('user-1', expect.any(Function), { duringCheckout: true });
    expect(carts.updateCart).toHaveBeenCalledWith({}, 'cart-1', { customerNote: null });
    expect(carts.createCheckout).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        cartRevision: 7,
        legalAcceptedAt: expect.any(Date),
        termsUrl: 'https://example.com/terms',
        articleOrderId: 'order-1',
        subscriptionIds: ['sub-plan-1', 'sub-plan-2'],
      }),
    );
    expect(notifications.publish).toHaveBeenCalledWith(
      'checkout.completed',
      expect.objectContaining({ checkoutId: 'checkout-1', articleOrderId: 'order-1' }),
      'user-1',
    );
  });

  it('keeps failed components in the cart (partial success) and reports backorders as placed', async () => {
    subscriptions.createSubscription.mockImplementation(async (_userId: string, planId: string) => {
      if (planId === 'plan-1') {
        throw new SubscriptionBackorderedException('Not enough stock', 'backorder-1');
      }

      throw new ConflictException('The plan cannot be confirmed now');
    });

    const result = await checkout();

    expect(result.components[1]).toEqual(
      expect.objectContaining({ status: CheckoutComponentStatus.BACKORDERED, error: 'Not enough stock' }),
    );
    expect(result.components[2]).toEqual(
      expect.objectContaining({ status: CheckoutComponentStatus.FAILED, error: 'The plan cannot be confirmed now' }),
    );
    // p2 failed: it stays in the cart.
    expect(carts.deleteItems.mock.calls.map((call) => call[2])).toEqual([['a1'], ['p1']]);
  });

  it('never shows internal error texts to customers', async () => {
    subscriptions.createSubscription.mockRejectedValue(new Error('duplicate key value violates "pk_internal"'));

    const result = await checkout();

    expect(result.components[1]?.error).toBe('The order could not be placed: try again later or contact us');
    expect(JSON.stringify(carts.createCheckout.mock.calls)).not.toContain('pk_internal');
  });

  it('places a plan without its code when the code was used up in the meantime', async () => {
    subscriptions.createSubscription.mockImplementation(async (_userId: string, planId: string, _c, _b, code) => {
      if (code) {
        throw new BadRequestException(PROMOTION_INVALID_CODE_MESSAGE);
      }

      return { id: `sub-${planId}`, number: 'S-1', status: SubscriptionStatus.PENDING_CONFIRMATION };
    });

    const result = await checkout();

    expect(result.components[1]).toEqual(
      expect.objectContaining({
        status: CheckoutComponentStatus.AWAITING_CONFIRMATION,
        promotionCode: 'PLAN10',
        promotionLost: true,
      }),
    );
  });

  it('does not pass codes that can no longer be redeemed', async () => {
    promotions.validateForCart.mockImplementation(async (_userId: string, code: string) => {
      if (code === 'GOODS') {
        throw new BadRequestException(PROMOTION_INVALID_CODE_MESSAGE);
      }

      return {};
    });

    const result = await checkout();

    expect(articleOrders.placeWithPromotions).toHaveBeenCalledWith('user-1', expect.anything(), []);
    expect(result.components[0]).toEqual(expect.objectContaining({ promotionLost: true }));
  });

  it('maps a backordered article order and a failing one', async () => {
    articleOrders.placeWithPromotions.mockResolvedValueOnce({
      order: { id: 'order-1', orderNumber: 'ORD-1', status: ArticleOrderStatus.BACKORDERED, backorderReason: 'Short' },
      lostPromotionCodes: [],
    });

    expect((await checkout()).components[0]).toEqual(
      expect.objectContaining({ status: CheckoutComponentStatus.BACKORDERED, error: 'Short' }),
    );

    articleOrders.placeWithPromotions.mockRejectedValueOnce(new ConflictException('Router: 1 short'));

    expect((await checkout()).components[0]).toEqual(
      expect.objectContaining({ status: CheckoutComponentStatus.FAILED, error: 'Router: 1 short' }),
    );
  });
});
