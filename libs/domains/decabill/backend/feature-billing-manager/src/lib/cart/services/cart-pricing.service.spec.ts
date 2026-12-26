import { PromotionAdvantageType } from '../../constants/promotion.constants';
import { BillingIntervalType } from '../../entities/service-plan.entity';

import { CartPricingService } from './cart-pricing.service';

describe('CartPricingService plan line', () => {
  const firstPeriod = { endsAt: '2027-01-01T00:00:00.000Z', days: 7, fullDays: 31, totalNet: 7, taxTotal: 0 };
  const lineOf = async (plan: object, preview: object) => {
    const service = Object.assign(Object.create(CartPricingService.prototype), {
      servicePlansRepository: {
        findById: async () => ({
          id: 'plan-1',
          name: 'Plan',
          isActive: true,
          billingIntervalType: BillingIntervalType.MONTH,
          billingIntervalValue: 1,
          billInAdvance: true,
          ...plan,
        }),
      },
      planPricingPreview: { preview: async () => ({ currency: 'EUR', grandTotal: 31, addonLines: [], ...preview }) },
    });

    return (await service.planLine('user-1', { id: 'item-1', planId: 'plan-1', position: 0 })).response;
  };

  it('asks for the days until the next billing date now, and the full price from then on', async () => {
    expect(await lineOf({}, { firstPeriod })).toMatchObject({
      state: 'ok',
      dueNowNet: 7,
      recurringNet: 31,
      plan: { firstPeriod: { days: 7, fullDays: 31, totalNet: 7 } },
    });
  });

  it('asks for the full price of a full first period, and nothing yet when billed afterwards', async () => {
    expect(await lineOf({}, {})).toMatchObject({ dueNowNet: 31, recurringNet: 31 });
    expect(await lineOf({ billInAdvance: false }, { firstPeriod })).toMatchObject({ dueNowNet: 0, recurringNet: 31 });
  });

  it('a one-time plan is paid once', async () => {
    expect(await lineOf({ billingIntervalType: BillingIntervalType.ONCE, billInAdvance: false }, {})).toMatchObject({
      dueNowNet: 31,
      recurringNet: null,
    });
  });

  it('has no amounts without a price in the customer currency', async () => {
    expect(await lineOf({}, { priceUnavailable: true, currency: 'USD' })).toMatchObject({
      state: 'unavailable',
      dueNowNet: null,
      recurringNet: null,
    });
  });
});

describe('CartPricingService cart', () => {
  const promotion = {
    code: 'SAVE',
    isActive: true,
    redeemableFrom: new Date('2020-01-01'),
    redeemableTo: new Date('2099-01-01'),
    advantageType: PromotionAdvantageType.PERCENTAGE,
    advantageConfig: { percent: 25 },
  };
  const article = (id: string, extra = {}) => ({
    id,
    kind: 'article',
    articleId: id,
    quantity: 1,
    position: 0,
    promotionCode: null,
    ...extra,
  });
  const goods = (id: string) => ({
    id,
    name: id,
    articleNumber: id,
    unit: 'piece',
    taxCategory: 'standard',
    weightKg: 1,
  });
  const setup = (options: {
    currency?: string;
    prices?: Record<string, number>;
    promotion?: object | null;
    stock?: string;
    shipping?: object;
  }) => {
    const prices = options.prices ?? { a: 10, b: 20 };
    const quote = jest.fn(async () => options.shipping ?? { status: 'charged', net: 4.9 });
    const service = Object.assign(Object.create(CartPricingService.prototype), {
      logger: { warn: jest.fn() },
      catalog: {
        sellableArticles: async () => ({
          currency: options.currency ?? 'EUR',
          articles: new Map(
            Object.entries(prices).map(([id, unitPriceNet]) => [id, { article: goods(id), unitPriceNet }]),
          ),
        }),
      },
      reservations: {
        positions: async () => new Map(),
        stockStatus: () => options.stock ?? 'in_stock',
        sellableQuantity: () => 5,
      },
      images: { rowsFor: async () => [] },
      dataSource: { getRepository: () => ({ find: async () => [goods('gone')] }) },
      servicePlansRepository: {
        findById: async () => ({
          id: 'plan-1',
          name: 'Plan',
          isActive: true,
          billInAdvance: true,
          billingIntervalType: BillingIntervalType.MONTH,
          billingIntervalValue: 1,
        }),
      },
      planPricingPreview: {
        preview: async () => ({ currency: options.currency ?? 'EUR', grandTotal: 30, addonLines: [] }),
      },
      promotionValidation: {
        resolvePromotion: async () => {
          if (options.promotion === null) {
            throw new Error('unknown code');
          }

          return { ...promotion, ...options.promotion };
        },
      },
      promotionRedemption: {
        fixedAmountIn: async () => 15,
        maxDiscountIn: async () => null,
      },
      taxCalculation: {
        computeLines: (lines: Array<{ unitPriceNet: number }>) => {
          const net = lines.reduce((sum, line) => sum + line.unitPriceNet, 0);

          return {
            lines: lines.map(() => ({ taxRate: 10 })),
            taxBreakdown: [{ taxRate: 10, taxAmount: net / 10 }],
            taxTotal: net / 10,
            totalGross: net * 1.1,
          };
        },
      },
      taxContext: { resolveForUser: async () => ({ treatment: {} }) },
      shippingQuotes: { quote },
      deliveryAddresses: { findDefault: async () => ({ country: 'DE' }) },
    }) as CartPricingService;

    return { service, quote };
  };
  const cart = (...items: object[]) => ({ id: 'cart', revision: 1, items }) as never;
  const plan = { id: 'p', kind: 'plan', planId: 'plan-1', position: 9, promotionCode: null };

  it('an empty cart costs nothing and cannot be ordered', async () => {
    await expect(setup({}).service.build('user-1', null)).resolves.toMatchObject({ totals: [], canCheckout: false });
  });

  it('adds goods, plans, discounts, shipping and taxes as the invoices will', async () => {
    const { service, quote } = setup({});
    const view = await service.build(
      'user-1',
      cart(article('a', { quantity: 3, promotionCode: 'SAVE' }), article('b', { position: 1 }), {
        ...plan,
        promotionCode: 'SAVE',
      }),
    );

    // 25 % of 3 x 10 and of the plan (30); shipping counts the goods only.
    expect(view.items.map(({ dueNowNet, discountNet, taxRate }) => [dueNowNet, discountNet, taxRate])).toEqual([
      [30, 7.5, 10],
      [20, 0, 10],
      [30, 7.5, 10],
    ]);
    expect(quote).toHaveBeenCalledWith({ currency: 'EUR', country: 'DE', weightKg: 4, goodsNet: 50 });
    expect(view.totals).toEqual([
      expect.objectContaining({
        currency: 'EUR',
        subtotalNet: 80,
        discountNet: 15,
        shippingNet: 4.9,
        totalGross: expect.closeTo(69.9 * 1.1, 5),
      }),
    ]);
    expect(view.canCheckout).toBe(true);
  });

  it('discounts are whole units of the currency', async () => {
    const { service } = setup({ currency: 'JPY', prices: { a: 333, b: 1001 } });
    const view = await service.build(
      'user-1',
      cart(article('a', { promotionCode: 'SAVE' }), article('b', { position: 1, promotionCode: 'SAVE' })),
    );
    const discounts = view.items.map(({ discountNet }) => discountNet);

    expect(discounts.every(Number.isInteger)).toBe(true);
    // 25 % of 1,334 yen.
    expect(discounts[0] + discounts[1]).toBe(334);
  });

  it('a fixed amount is given once for all articles, and never more than they cost', async () => {
    const fixed = { advantageType: PromotionAdvantageType.FIXED_AMOUNT_NET, advantageConfig: { amountNet: 15 } };
    const coded = [article('a', { promotionCode: 'SAVE' }), article('b', { position: 1, promotionCode: 'SAVE' })];
    const view = await setup({ promotion: fixed }).service.build('user-1', cart(...coded));

    expect(view.items.map(({ discountNet }) => discountNet)).toEqual([5, 10]);
    const cheap = await setup({ promotion: fixed, prices: { a: 1, b: 2 } }).service.build('user-1', cart(...coded));

    expect(cheap.totals[0]).toMatchObject({ subtotalNet: 3, discountNet: 3 });
  });

  it.each([null, { isActive: false }, { redeemableTo: new Date('2021-01-01') }])(
    'a code that does not work gives nothing: %j',
    async (code) => {
      const view = await setup({ promotion: code }).service.build(
        'user-1',
        cart(article('a', { promotionCode: 'SAVE' })),
      );

      expect(view.items[0].discountNet).toBe(0);
      expect(view.canCheckout).toBe(true);
    },
  );

  it.each([
    ['sold out', { stock: 'out_of_stock' }, 'a', 'unavailable', false],
    ['on backorder', { stock: 'backorder' }, 'a', 'backorder', true],
    ['no longer sold', {}, 'gone', 'unavailable', false],
    ['not shipped there', { shipping: { status: 'unavailable', net: 0 } }, 'a', 'unavailable', false],
  ])('an article that is %s', async (_what, options, id, state, canCheckout) => {
    const view = await setup(options).service.build('user-1', cart(article(id)));

    expect(view.items[0].state).toBe(state);
    expect(view.canCheckout).toBe(canCheckout);
  });

  it('free shipping is shown as free', async () => {
    const view = await setup({ shipping: { status: 'free', net: 0 } }).service.build('user-1', cart(article('a')));

    expect(view.totals[0]).toMatchObject({ shippingNet: 0, shippingFree: true });
  });
});
