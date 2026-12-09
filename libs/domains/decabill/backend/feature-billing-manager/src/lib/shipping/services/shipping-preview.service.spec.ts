import { ShippingPreviewService } from './shipping-preview.service';

describe('ShippingPreviewService', () => {
  const quotes = { quote: jest.fn(), termsOf: jest.fn() };
  const subscriptionShipping = { quoteForPlan: jest.fn() };
  const catalog = { sellableArticles: jest.fn() };
  const carts = { findByUser: jest.fn() };
  const deliveryAddresses = { findOwnedOrThrow: jest.fn(), findDefault: jest.fn() };
  const servicePlans = { findById: jest.fn() };
  const customerCurrency = { resolve: jest.fn(async () => 'EUR') };
  const service = new ShippingPreviewService(
    quotes as never,
    subscriptionShipping as never,
    catalog as never,
    carts as never,
    deliveryAddresses as never,
    servicePlans as never,
    customerCurrency as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    carts.findByUser.mockResolvedValue({
      deliveryAddressId: 'addr-cart',
      items: [{ kind: 'article', articleId: 'a1', quantity: '2' }],
    });
    deliveryAddresses.findOwnedOrThrow.mockResolvedValue({ country: 'DE' });
    catalog.sellableArticles.mockResolvedValue({
      articles: new Map([
        ['a1', { article: { weightKg: '1' }, unitPriceNet: 10 }],
        ['a2', { article: { weightKg: '0.5' }, unitPriceNet: 15 }],
      ]),
    });
    quotes.quote.mockResolvedValue({ status: 'charged', net: 4.95, zoneName: 'Germany', zoneId: 'z1', rateId: 'r1' });
    quotes.termsOf.mockResolvedValue({ freeFromNet: 50, fromNet: 4.95 });
  });

  it('quotes an article together with the goods in the cart, to the cart address', async () => {
    const preview = await service.preview('u1', { articleId: 'a2', quantity: 1 });

    expect(deliveryAddresses.findOwnedOrThrow).toHaveBeenCalledWith('u1', 'addr-cart');
    expect(quotes.quote).toHaveBeenCalledWith({ currency: 'EUR', country: 'DE', weightKg: 2.5, goodsNet: 35 });
    expect(preview).toMatchObject({
      status: 'charged',
      net: 4.95,
      country: 'DE',
      freeFromNet: 50,
      fromNet: 4.95,
      missingForFreeNet: 15,
      includesCart: true,
    });
  });

  it('quotes a plan on its own and says when there is no address yet', async () => {
    servicePlans.findById.mockResolvedValue({ id: 'p1', isActive: true, inventoryArticles: [] });
    subscriptionShipping.quoteForPlan.mockResolvedValue({
      status: 'free',
      net: 0,
      zoneName: 'Germany',
      zoneId: 'z1',
      rateId: null,
    });

    await expect(service.preview('u1', { planId: 'p1' })).resolves.toMatchObject({
      status: 'free',
      includesCart: false,
    });
    expect(quotes.quote).not.toHaveBeenCalled();

    carts.findByUser.mockResolvedValue(null);
    deliveryAddresses.findDefault.mockResolvedValue(null);
    await expect(service.preview('u1', { articleId: 'a2', quantity: 1 })).resolves.toMatchObject({
      status: 'no_address',
    });
  });

  it('rejects inactive plans and mixed requests', async () => {
    servicePlans.findById.mockResolvedValue({ id: 'p1', isActive: false });

    await expect(service.preview('u1', { planId: 'p1' })).rejects.toThrow('not available');
    await expect(service.preview('u1', { planId: 'p1', articleId: 'a1' })).rejects.toThrow('either');
  });
});
