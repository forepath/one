import { BadRequestException, NotFoundException } from '@nestjs/common';

import { CART_SECRET_PLACEHOLDER, CartItemKind } from '../constants/cart.constants';
import type { CartItemEntity } from '../entities/cart-item.entity';
import type { CartEntity } from '../entities/cart.entity';

import { allocateRedemptions, CartService } from './cart.service';

function item(partial: Partial<CartItemEntity>): CartItemEntity {
  return {
    id: 'i',
    cartId: 'cart-1',
    position: 0,
    kind: CartItemKind.ARTICLE,
    addonIds: [],
    createdAt: new Date(),
    updatedAt: new Date(),
    ...partial,
  } as CartItemEntity;
}

describe('allocateRedemptions', () => {
  const plan1 = item({ id: 'p1', kind: CartItemKind.PLAN, position: 0 });
  const article1 = item({ id: 'a1', kind: CartItemKind.ARTICLE, position: 1 });
  const plan2 = item({ id: 'p2', kind: CartItemKind.PLAN, position: 2 });
  const article2 = item({ id: 'a2', kind: CartItemKind.ARTICLE, position: 3 });

  it('assigns everything without a limit', () => {
    expect(allocateRedemptions([plan1, article1, plan2, article2], null).limited).toEqual([]);
  });

  it('counts every plan line and all article lines together as one redemption each', () => {
    const { assigned, limited } = allocateRedemptions([plan1, article1, plan2, article2], 2);

    // p1 (1), a1 (2, article slot), p2 (no room), a2 (shares the article slot)
    expect(assigned.map((line) => line.id)).toEqual(['p1', 'a1', 'a2']);
    expect(limited.map((line) => line.id)).toEqual(['p2']);
  });

  it('leaves everything out when no redemption is left', () => {
    expect(allocateRedemptions([plan1, article1], 0).assigned).toEqual([]);
  });
});

describe('CartService', () => {
  let cart: CartEntity;
  let carts: {
    findByUser: jest.Mock;
    summary: jest.Mock;
    mutate: jest.Mock;
    ownedItemOrThrow: jest.Mock;
    saveItem: jest.Mock;
    deleteItems: jest.Mock;
    updateCart: jest.Mock;
  };
  let pricing: { build: jest.Mock };
  let realtime: { emitCartUpdated: jest.Mock };
  let catalog: { sellableArticles: jest.Mock };
  let plans: { findById: jest.Mock };
  let preparation: { prepareForUser: jest.Mock };
  let profiles: { isProfileComplete: jest.Mock; findByUserId: jest.Mock };
  let addresses: { findOwnedOrThrow: jest.Mock };
  let promotions: { validateForCart: jest.Mock };
  let reservations: { positions: jest.Mock; stockStatus: jest.Mock; combinedStockStatus: jest.Mock };
  let service: CartService;
  const article = { id: 'art-1', unit: 'piece', name: 'Router', shopMaxQuantityPerOrder: 5 };

  beforeEach(() => {
    cart = { id: 'cart-1', userId: 'user-1', revision: 3, items: [] } as unknown as CartEntity;
    carts = {
      findByUser: jest.fn(async () => cart),
      summary: jest.fn(async () => ({ revision: 4, count: cart.items!.length })),
      mutate: jest.fn(async (_userId: string, fn: (manager: unknown, c: CartEntity) => Promise<unknown>) =>
        fn({}, cart),
      ),
      ownedItemOrThrow: jest.fn((c: Pick<CartEntity, 'items'>, id: string) => {
        const found = (c.items ?? []).find((candidate) => candidate.id === id);

        if (!found) {
          throw new NotFoundException('Cart item not found');
        }

        return found;
      }),
      saveItem: jest.fn(async (_manager: unknown, row: Partial<CartItemEntity>) => row),
      deleteItems: jest.fn(),
      updateCart: jest.fn(),
    };
    pricing = { build: jest.fn(async () => ({ items: [] })) };
    realtime = { emitCartUpdated: jest.fn() };
    catalog = {
      sellableArticles: jest.fn(async () => ({
        currency: 'EUR',
        articles: new Map([['art-1', { article, unitPriceNet: 10 }]]),
      })),
    };
    plans = { findById: jest.fn(async () => ({ id: 'plan-1', isActive: true, billingIntervalType: 'month' })) };
    preparation = { prepareForUser: jest.fn() };
    profiles = { isProfileComplete: jest.fn(() => true), findByUserId: jest.fn() };
    addresses = { findOwnedOrThrow: jest.fn() };
    promotions = { validateForCart: jest.fn() };
    reservations = {
      positions: jest.fn(async () => new Map()),
      stockStatus: jest.fn(() => 'in_stock'),
      combinedStockStatus: jest.fn(async () => 'in_stock'),
    };
    service = new CartService(
      carts as never,
      pricing as never,
      realtime as never,
      catalog as never,
      plans as never,
      preparation as never,
      profiles as never,
      addresses as never,
      promotions as never,
      reservations as never,
    );
  });

  describe('stock', () => {
    it('rejects an article quantity that cannot be delivered, counting what is in the cart already', async () => {
      cart.items = [item({ id: 'line-1', articleId: 'art-1', quantity: '2' })];
      reservations.stockStatus.mockReturnValue('out_of_stock');

      await expect(
        service.addItem('user-1', { kind: CartItemKind.ARTICLE, articleId: 'art-1', quantity: 1 }),
      ).rejects.toThrow('Not enough stock for this quantity');
      expect(reservations.stockStatus).toHaveBeenCalledWith(undefined, 3);
      expect(carts.saveItem).not.toHaveBeenCalled();
    });

    it('accepts a short quantity of an article that allows backorders', async () => {
      reservations.stockStatus.mockReturnValue('backorder');

      await service.addItem('user-1', { kind: CartItemKind.ARTICLE, articleId: 'art-1', quantity: 4 });

      expect(carts.saveItem).toHaveBeenCalledWith({}, expect.objectContaining({ quantity: '4' }));
    });

    it('rejects raising a line quantity beyond stock but always allows lowering it', async () => {
      cart.items = [item({ id: 'line-1', articleId: 'art-1', quantity: '3' })];
      reservations.stockStatus.mockReturnValue('out_of_stock');

      await expect(service.updateItem('user-1', 'line-1', { quantity: 4 })).rejects.toThrow(
        'Not enough stock for this quantity',
      );

      await service.updateItem('user-1', 'line-1', { quantity: 2 });

      expect(carts.saveItem).toHaveBeenCalledTimes(1);
      expect(carts.saveItem).toHaveBeenCalledWith({}, { id: 'line-1', quantity: '2' });
    });

    it('rejects plans whose goods cannot be delivered, as the order wizard does', async () => {
      const goods = { inventoryArticles: [{ articleId: 'art-1', quantity: 1 }] };

      plans.findById.mockResolvedValue({ id: 'plan-1', isActive: true, billingIntervalType: 'month', ...goods });
      reservations.combinedStockStatus.mockResolvedValue('out_of_stock');
      await expect(service.addItem('user-1', { kind: CartItemKind.PLAN, planId: 'plan-1' })).rejects.toThrow(
        'out of stock',
      );

      // Short, but confirmation-first plans cannot become a backorder.
      plans.findById.mockResolvedValue({
        id: 'plan-1',
        isActive: true,
        billingIntervalType: 'month',
        serviceTypeId: 'st-1',
        orderHandling: 'confirmation',
        ...goods,
      });
      reservations.combinedStockStatus.mockResolvedValue('backorder');
      await expect(service.addItem('user-1', { kind: CartItemKind.PLAN, planId: 'plan-1' })).rejects.toThrow(
        'not in stock',
      );

      // Short instant plans with a service type are backordered at checkout.
      plans.findById.mockResolvedValue({
        id: 'plan-1',
        isActive: true,
        billingIntervalType: 'month',
        serviceTypeId: 'st-1',
        orderHandling: 'instant',
        ...goods,
      });
      await service.addItem('user-1', { kind: CartItemKind.PLAN, planId: 'plan-1' });

      expect(carts.saveItem).toHaveBeenCalledTimes(1);
    });
  });

  it('adds an article line and pushes the new revision to the owner', async () => {
    await service.addItem('user-1', { kind: CartItemKind.ARTICLE, articleId: 'art-1', quantity: 2 });

    expect(carts.saveItem).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ kind: CartItemKind.ARTICLE, articleId: 'art-1', quantity: '2', position: 0 }),
    );
    expect(realtime.emitCartUpdated).toHaveBeenCalledWith('user-1', { revision: 4, count: 0 });
  });

  it('adds to the quantity of an article already in the cart (max per order applies to the sum)', async () => {
    cart.items = [item({ id: 'line-1', articleId: 'art-1', quantity: '4' })];

    await expect(
      service.addItem('user-1', { kind: CartItemKind.ARTICLE, articleId: 'art-1', quantity: 2 }),
    ).rejects.toThrow('At most 5');

    await service.addItem('user-1', { kind: CartItemKind.ARTICLE, articleId: 'art-1', quantity: 1 });

    expect(carts.saveItem).toHaveBeenCalledWith({}, { id: 'line-1', quantity: '5' });
  });

  it('rejects articles that are not sold in the shop', async () => {
    catalog.sellableArticles.mockResolvedValue({ currency: 'EUR', articles: new Map() });

    await expect(
      service.addItem('user-1', { kind: CartItemKind.ARTICLE, articleId: 'art-2', quantity: 1 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(carts.mutate).not.toHaveBeenCalled();
  });

  it('validates plan lines like an order once the billing profile is complete', async () => {
    await service.addItem('user-1', {
      kind: CartItemKind.PLAN,
      planId: 'plan-1',
      requestedConfig: { location: 'fsn1' },
    });

    expect(preparation.prepareForUser).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({ planId: 'plan-1', requestedConfig: { location: 'fsn1' } }),
      { throwOnUnavailable: false },
    );
    expect(carts.saveItem).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ kind: CartItemKind.PLAN, planId: 'plan-1', requestedConfig: { location: 'fsn1' } }),
    );
  });

  it('never stores the secret placeholder in a new plan line', async () => {
    await service.addItem('user-1', {
      kind: CartItemKind.PLAN,
      planId: 'plan-1',
      requestedConfig: { staticApiKey: CART_SECRET_PLACEHOLDER },
    });

    expect(carts.saveItem).toHaveBeenCalledWith({}, expect.objectContaining({ requestedConfig: {} }));
  });

  it('keeps stored secrets when an edited plan line sends the placeholder back', async () => {
    cart.items = [
      item({
        id: 'line-1',
        kind: CartItemKind.PLAN,
        planId: 'plan-1',
        requestedConfig: { staticApiKey: 'secret', location: 'fsn1' },
      }),
    ];

    await service.updateItem('user-1', 'line-1', {
      requestedConfig: { staticApiKey: CART_SECRET_PLACEHOLDER, location: 'nbg1' },
    });

    expect(carts.saveItem).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ id: 'line-1', requestedConfig: { staticApiKey: 'secret', location: 'nbg1' } }),
    );
  });

  it('rejects inactive plans and one-time plans with add-ons', async () => {
    plans.findById.mockResolvedValueOnce({ id: 'plan-1', isActive: false });
    await expect(service.addItem('user-1', { kind: CartItemKind.PLAN, planId: 'plan-1' })).rejects.toThrow(
      'no longer available',
    );

    plans.findById.mockResolvedValueOnce({ id: 'plan-1', isActive: true, billingIntervalType: 'once' });
    await expect(
      service.addItem('user-1', { kind: CartItemKind.PLAN, planId: 'plan-1', addonIds: ['a'] }),
    ).rejects.toThrow('add-ons');
  });

  it("reports another customer's line as missing", async () => {
    await expect(service.removeItem('user-1', 'foreign-line')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('checks the ownership of the delivery address', async () => {
    addresses.findOwnedOrThrow.mockRejectedValue(new NotFoundException('Delivery address not found'));

    await expect(
      service.update('user-1', { deliveryAddressId: '00000000-0000-4000-8000-000000000000' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(carts.mutate).not.toHaveBeenCalled();
  });

  describe('applyPromotionCode', () => {
    beforeEach(() => {
      cart.items = [
        item({ id: 'p1', kind: CartItemKind.PLAN, planId: 'plan-1', position: 0, promotionCode: 'OLD' }),
        item({ id: 'a1', kind: CartItemKind.ARTICLE, articleId: 'art-1', position: 1 }),
      ];
      promotions.validateForCart.mockResolvedValue({
        promotion: { code: 'NEW' },
        eligibleKeys: ['p1', 'a1'],
        remainingRedemptions: null,
      });
    });

    it('returns conflicts without changing anything when no resolution was sent', async () => {
      const result = await service.applyPromotionCode('user-1', { code: 'new' });

      expect(result).toEqual(
        expect.objectContaining({ applied: false, conflicts: [{ itemId: 'p1', currentCode: 'OLD' }] }),
      );
      expect(carts.mutate).not.toHaveBeenCalled();
    });

    it('keeps existing codes on request (free lines only)', async () => {
      const result = await service.applyPromotionCode('user-1', { code: 'new', conflictResolution: 'keep_existing' });

      expect(result.appliedItemIds).toEqual(['a1']);
      expect(carts.saveItem).toHaveBeenCalledWith({}, { id: 'a1', promotionCode: 'NEW' });
      expect(carts.saveItem).not.toHaveBeenCalledWith({}, { id: 'p1', promotionCode: 'NEW' });
    });

    it('replaces existing codes on request', async () => {
      const result = await service.applyPromotionCode('user-1', { code: 'new', conflictResolution: 'replace' });

      expect(result.appliedItemIds).toEqual(['p1', 'a1']);
    });

    it('passes invalid codes through as the generic error', async () => {
      promotions.validateForCart.mockRejectedValue(new BadRequestException('Invalid or expired promotion code'));

      await expect(service.applyPromotionCode('user-1', { code: 'x' })).rejects.toThrow(
        'Invalid or expired promotion code',
      );
    });
  });
});
