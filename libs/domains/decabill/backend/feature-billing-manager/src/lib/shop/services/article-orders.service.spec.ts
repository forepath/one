import { BadRequestException, ConflictException } from '@nestjs/common';

import { InventoryWithdrawalRequestStatus } from '../../inventory/constants/inventory.constants';
import { TaxCalculationService } from '../../services/tax-calculation.service';
import { TaxRateConfigService } from '../../services/tax-rate-config.service';
import { ArticleOrderStatus, OrderHandling } from '../constants/shop.constants';

import { ArticleOrdersService } from './article-orders.service';

describe('ArticleOrdersService', () => {
  const address = {
    recipientName: 'Jane Doe',
    addressLine1: 'Main St 1',
    postalCode: '10115',
    city: 'Berlin',
    country: 'DE',
  };
  const article = {
    id: 'a1',
    articleNumber: 'ART-000001',
    name: 'Router',
    shopTitle: 'Fiber router',
    unit: 'piece',
    salesPriceNet: '99.5000',
    taxCategory: 'standard',
    currency: 'EUR',
    shopMaxQuantityPerOrder: '3',
    orderHandling: OrderHandling.INSTANT,
  };
  let stored: Record<string, any>;
  const manager = {};
  const dataSource = {
    transaction: jest.fn((run: (em: unknown) => unknown) => run(manager)),
    query: jest.fn(),
  };
  const ordersRepository = {
    insert: jest.fn(async (_em: unknown, order: Record<string, unknown>, lines: Array<Record<string, unknown>>) => {
      stored = {
        ...order,
        id: 'o1',
        createdAt: new Date(),
        updatedAt: new Date(),
        lines: lines.map((line, i) => ({ ...line, id: `line${i}` })),
      };

      return stored;
    }),
    findByIdOrThrow: jest.fn(async () => stored),
    transition: jest.fn(async (_id: string, from: string[], patch: Record<string, unknown>) => {
      if (!from.includes(stored.status)) {
        return false;
      }

      stored = { ...stored, ...patch };

      return true;
    }),
    update: jest.fn(async (_id: string, patch: Record<string, unknown>) => {
      stored = { ...stored, ...patch };
    }),
    setLineRequest: jest.fn(),
    findAll: jest.fn(),
    countByStatus: jest.fn(),
    findBackorderedIds: jest.fn(),
    countUnconfirmedOrders: jest.fn(),
  };
  const catalog = { sellableArticles: jest.fn() };
  const reservations = {
    withReservationLock: jest.fn((fn: () => unknown) => fn()),
    shortages: jest.fn(),
    positions: jest.fn().mockResolvedValue(new Map([['a1', { available: 3, minimumStock: 0, allowBackorders: true }]])),
    stockStatus: jest.fn((position: { available: number; allowBackorders: boolean } | undefined, quantity: number) =>
      position && position.available >= quantity
        ? 'in_stock'
        : position?.allowBackorders
          ? 'backorder'
          : 'out_of_stock',
    ),
  };
  const deliveryAddresses = { resolveForOrder: jest.fn().mockResolvedValue(address) };
  const withdrawalRequests = {
    raiseForArticleOrder: jest.fn().mockResolvedValue(new Map([['line0', 'req1']])),
    findForArticleOrders: jest.fn().mockResolvedValue([]),
    onDecided: jest.fn(),
    cancelPendingFor: jest.fn().mockResolvedValue(0),
  };
  // Invoices: draft until issued (issuing marks them); issued ids survive within a test.
  const issuedInvoices = new Set<string>();
  const invoiceService = {
    createDraft: jest.fn().mockResolvedValue({ id: 'draft1' }),
    voidInvoice: jest.fn(),
    discardDraft: jest.fn().mockResolvedValue(undefined),
    statusOf: jest.fn(async (id: string) => (issuedInvoices.has(id) ? 'issued' : 'draft')),
  };
  const issueDraftDefault = async (id: string) => {
    issuedInvoices.add(id);

    return { id };
  };
  const invoiceIssuance = { issueDraft: jest.fn(issueDraftDefault) };
  const customerProfiles = { getByUserId: jest.fn(), isProfileComplete: jest.fn() };
  const numberSequences = {
    nextDocumentNumber: jest.fn().mockResolvedValue({ number: 'ORD-2026-00001', numberScope: '__shared__' }),
  };
  const notifications = { publish: jest.fn() };
  const taxContext = {
    resolveForUser: jest.fn().mockResolvedValue({
      treatment: { taxMode: 'domestic_vat', taxCountryCode: 'DE', invoiceNote: '' },
      forceChargeNonEuIssuerEuB2b: false,
    }),
  };
  const shipmentsRepository = { findByIds: jest.fn().mockResolvedValue([]) };
  const service = new ArticleOrdersService(
    dataSource as never,
    ordersRepository as never,
    catalog as never,
    reservations as never,
    deliveryAddresses as never,
    withdrawalRequests as never,
    invoiceService as never,
    invoiceIssuance as never,
    customerProfiles as never,
    numberSequences as never,
    { findByIdForTenant: jest.fn().mockResolvedValue({ email: 'c@example.com' }) } as never,
    notifications as never,
    { log: jest.fn() } as never,
    new TaxCalculationService(new TaxRateConfigService()),
    taxContext as never,
    shipmentsRepository as never,
  );
  const dto = { lines: [{ articleId: 'a1', quantity: 2 }] };
  const sellable = (value: typeof article) => ({
    currency: 'EUR',
    articles: new Map([['a1', { article: value, unitPriceNet: Number(value.salesPriceNet) }]]),
  });

  beforeEach(() => {
    jest.clearAllMocks();
    issuedInvoices.clear();
    customerProfiles.isProfileComplete.mockReturnValue(true);
    catalog.sellableArticles.mockResolvedValue(sellable(article));
    reservations.shortages.mockResolvedValue([]);
    ordersRepository.countUnconfirmedOrders.mockResolvedValue(0);
  });

  describe('list', () => {
    beforeEach(() => ordersRepository.findAll.mockResolvedValue({ items: [], total: 0 }));

    it('narrows the administration list to one customer by the query user id', async () => {
      await service.list(undefined, { userId: 'u2', status: ArticleOrderStatus.BACKORDERED, search: 'x' } as never);

      expect(ordersRepository.findAll).toHaveBeenCalledWith(25, 0, {
        userId: 'u2',
        status: ArticleOrderStatus.BACKORDERED,
        search: 'x',
      });
    });

    it('keeps the customer list on the caller even when a query user id is passed', async () => {
      await service.list('u1', { userId: 'u2' } as never);

      expect(ordersRepository.findAll).toHaveBeenCalledWith(25, 0, expect.objectContaining({ userId: 'u1' }));
    });

    it('lists the whole tenant without a user id', async () => {
      await service.list(undefined, {});

      expect(ordersRepository.findAll).toHaveBeenCalledWith(25, 0, expect.objectContaining({ userId: undefined }));
    });
  });

  it('caps orders that wait for confirmation per customer', async () => {
    ordersRepository.countUnconfirmedOrders.mockResolvedValue(5);

    await expect(service.place('u1', dto)).rejects.toThrow('At most 5 orders may wait for confirmation');
    expect(ordersRepository.insert).not.toHaveBeenCalled();
  });

  it('checks the cap again under the reservation lock (parallel orders cannot exceed it)', async () => {
    // The fast check before pricing passes; a parallel order filled the last slot before the lock was taken.
    ordersRepository.countUnconfirmedOrders.mockResolvedValueOnce(4).mockResolvedValueOnce(5);

    await expect(service.place('u1', dto)).rejects.toThrow('At most 5 orders may wait for confirmation');
    expect(reservations.withReservationLock).toHaveBeenCalled();
    expect(ordersRepository.insert).not.toHaveBeenCalled();
  });

  it('confirms an instant order: invoice without article references, one request per line', async () => {
    const order = await service.place('u1', dto);

    expect(order.status).toBe(ArticleOrderStatus.CONFIRMED);
    expect(order.orderNumber).toBe('ORD-2026-00001');
    expect(order.totalNet).toBe(199);
    expect(invoiceService.createDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'u1',
        currency: 'EUR',
        lineInputs: [
          {
            description: 'Fiber router (ART-000001)',
            quantity: 2,
            unitPriceNet: 99.5,
            taxCategory: 'standard',
            // Revenue cost center: the article's default (the order raises the withdrawal requests itself).
            inventoryArticleId: 'a1',
          },
        ],
      }),
    );
    expect(invoiceIssuance.issueDraft).toHaveBeenCalledWith('draft1', { inventoryRequestsBySource: true });
    expect(withdrawalRequests.raiseForArticleOrder).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'o1', invoiceId: 'draft1', deliveryAddress: address }),
      expect.any(Array),
    );
    expect(ordersRepository.setLineRequest).toHaveBeenCalledWith('line0', 'req1');
    expect(notifications.publish).toHaveBeenCalledWith('article_order.confirmed', expect.any(Object), 'u1');
  });

  it('keeps orders of articles with confirmation handling pending (reserving)', async () => {
    catalog.sellableArticles.mockResolvedValue(sellable({ ...article, orderHandling: OrderHandling.CONFIRMATION }));

    const order = await service.place('u1', dto);

    expect(order.status).toBe(ArticleOrderStatus.PENDING_CONFIRMATION);
    expect(invoiceService.createDraft).not.toHaveBeenCalled();
  });

  it('rejects short orders unless every short article allows backorders and the customer agreed', async () => {
    reservations.shortages.mockResolvedValue([{ articleId: 'a1', name: 'Router', allowBackorders: true }]);

    await expect(service.place('u1', dto)).rejects.toBeInstanceOf(ConflictException);

    const order = await service.place('u1', { ...dto, autoBackorder: true });

    expect(order.status).toBe(ArticleOrderStatus.BACKORDERED);
    expect(order.backorderReason).toBe('Not enough stock: Router');
    expect(invoiceService.createDraft).not.toHaveBeenCalled();

    reservations.shortages.mockResolvedValue([{ articleId: 'a1', name: 'Router', allowBackorders: false }]);
    await expect(service.place('u1', { ...dto, autoBackorder: true })).rejects.toBeInstanceOf(ConflictException);
  });

  it('validates the order lines before anything is written', async () => {
    customerProfiles.isProfileComplete.mockReturnValueOnce(false);
    await expect(service.place('u1', dto)).rejects.toThrow('A complete billing profile is required to order');

    await expect(
      service.place('u1', {
        lines: [
          { articleId: 'a1', quantity: 1 },
          { articleId: 'a1', quantity: 1 },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.place('u1', { lines: [{ articleId: 'a1', quantity: 4 }] })).rejects.toThrow(
      'At most 3 of Fiber router per order',
    );
    await expect(service.place('u1', { lines: [{ articleId: 'a1', quantity: 1.5 }] })).rejects.toThrow('whole units');
    catalog.sellableArticles.mockResolvedValue({ currency: 'EUR', articles: new Map() });
    await expect(service.place('u1', dto)).rejects.toThrow('not available in the shop');
    expect(ordersRepository.insert).not.toHaveBeenCalled();
  });

  it('returns a failed instant confirmation to pending confirmation', async () => {
    invoiceIssuance.issueDraft.mockRejectedValueOnce(new Error('Billing issuer is not configured'));

    const order = await service.place('u1', dto);

    expect(order.status).toBe(ArticleOrderStatus.PENDING_CONFIRMATION);
    expect(order.confirmedAt).toBeNull();
    // The draft that could not be issued is removed (issued by hand it would raise requests next to the order's).
    expect(invoiceService.discardDraft).toHaveBeenCalledWith('draft1');
    expect(stored.invoiceId).toBeNull();
  });

  it('retries with the same invoice when issuing failed after the invoice was committed (PDF, e-mail)', async () => {
    catalog.sellableArticles.mockResolvedValue(sellable({ ...article, orderHandling: OrderHandling.CONFIRMATION }));
    await service.place('u1', dto);
    invoiceIssuance.issueDraft.mockImplementationOnce(async (id: string) => {
      issuedInvoices.add(id);
      throw new Error('PDF storage unavailable');
    });

    await expect(service.confirm('o1', 'admin1')).rejects.toThrow('PDF storage unavailable');
    expect(stored.status).toBe(ArticleOrderStatus.PENDING_CONFIRMATION);
    expect(stored.invoiceId).toBe('draft1');
    expect(invoiceService.discardDraft).not.toHaveBeenCalled();

    await service.confirm('o1', 'admin1');
    expect(stored.status).toBe(ArticleOrderStatus.CONFIRMED);
    expect(invoiceService.createDraft).toHaveBeenCalledTimes(1);
    expect(invoiceIssuance.issueDraft).toHaveBeenCalledTimes(1);
  });

  it('lets customers cancel only orders that were not invoiced', async () => {
    catalog.sellableArticles.mockResolvedValue(sellable({ ...article, orderHandling: OrderHandling.CONFIRMATION }));
    await service.place('u1', dto);

    await expect(service.cancel('o1', 'u1')).resolves.toEqual(
      expect.objectContaining({ status: ArticleOrderStatus.CANCELLED }),
    );
    // Atomic with a confirmation issuing the invoice, and nothing the order raised stays pending.
    expect(ordersRepository.transition).toHaveBeenCalledWith(
      'o1',
      expect.any(Array),
      expect.objectContaining({ status: ArticleOrderStatus.CANCELLED }),
      undefined,
      { uninvoiced: true },
    );
    expect(withdrawalRequests.cancelPendingFor).toHaveBeenCalledWith({ articleOrderId: 'o1' }, 'Order cancelled');
    await expect(service.cancel('o1', 'u1')).rejects.toBeInstanceOf(ConflictException);
  });

  it('keeps an order invoiced by a failed confirmation from being cancelled; declining voids the invoice', async () => {
    // Invoice issued, then raising the requests fails: back to pending confirmation with the invoice.
    withdrawalRequests.raiseForArticleOrder.mockRejectedValueOnce(new Error('request failed'));
    await service.place('u1', dto);
    expect(stored.status).toBe(ArticleOrderStatus.PENDING_CONFIRMATION);
    expect(stored.invoiceId).toBe('draft1');

    await expect(service.cancel('o1', 'u1')).rejects.toThrow('invoiced already');
    expect(stored.status).toBe(ArticleOrderStatus.PENDING_CONFIRMATION);

    await service.decline('o1', 'admin1', 'Out of stock');
    expect(stored.status).toBe(ArticleOrderStatus.DECLINED);
    expect(withdrawalRequests.cancelPendingFor).toHaveBeenCalledWith({ articleOrderId: 'o1' }, 'Order declined');
    expect(invoiceService.voidInvoice).toHaveBeenCalledWith(
      'draft1',
      null,
      'admin1',
      { articleOrderId: 'o1' },
      expect.objectContaining({ note: expect.any(Function) }),
    );

    // The void note is rendered in the language of the voided invoice.
    const { note } = invoiceService.voidInvoice.mock.calls[0][4] as { note: (language: string) => string };

    expect(note('en')).toBe('Order ORD-2026-00001 declined');
    expect(note('de')).toBe('Bestellung ORD-2026-00001 abgelehnt');
  });

  it('places a backordered order again once in stock', async () => {
    reservations.shortages.mockResolvedValueOnce([{ articleId: 'a1', name: 'Router', allowBackorders: true }]);
    await service.place('u1', { ...dto, autoBackorder: true });
    dataSource.query.mockResolvedValue([{ order_handling: 'instant' }]);

    reservations.shortages.mockResolvedValueOnce([{ articleId: 'a1', name: 'Router', allowBackorders: true }]);
    await service.retryBackorder('o1');
    expect(stored.status).toBe(ArticleOrderStatus.BACKORDERED);

    await service.retryBackorder('o1');
    expect(stored.status).toBe(ArticleOrderStatus.CONFIRMED);
    expect(invoiceIssuance.issueDraft).toHaveBeenCalled();
  });

  it('closes a confirmed order without a shipment once every line is withdrawn', async () => {
    await service.place('u1', dto);

    withdrawalRequests.findForArticleOrders.mockResolvedValueOnce([
      { status: InventoryWithdrawalRequestStatus.PENDING, shipmentId: null },
    ]);
    await expect(service.closeWithoutShipment('o1', 'admin1')).rejects.toThrow('must be withdrawn first');

    withdrawalRequests.findForArticleOrders.mockResolvedValueOnce([
      { status: InventoryWithdrawalRequestStatus.ACCEPTED, shipmentId: 'shp1' },
    ]);
    shipmentsRepository.findByIds.mockResolvedValueOnce([{ id: 'shp1', status: 'open' }]);
    await expect(service.closeWithoutShipment('o1', 'admin1')).rejects.toThrow('open shipment');

    withdrawalRequests.findForArticleOrders.mockResolvedValueOnce([
      { status: InventoryWithdrawalRequestStatus.ACCEPTED, shipmentId: null },
    ]);
    await service.closeWithoutShipment('o1', 'admin1', 'Picked up at the counter');
    expect(stored.status).toBe(ArticleOrderStatus.SHIPPED);
    expect(stored.decisionNote).toBe('Picked up at the counter');
    expect(notifications.publish).toHaveBeenCalledWith('article_order.shipped', expect.any(Object), 'u1');

    await expect(service.closeWithoutShipment('o1', 'admin1')).rejects.toThrow('Only confirmed orders');
  });

  it('lets administrators retry only backordered orders', async () => {
    await service.place('u1', dto);

    await expect(service.retryBackorderNow('o1')).rejects.toThrow('Only backordered orders can be retried');

    reservations.shortages.mockResolvedValueOnce([{ articleId: 'a1', name: 'Router', allowBackorders: true }]);
    await service.place('u1', { ...dto, autoBackorder: true });
    dataSource.query.mockResolvedValue([{ order_handling: 'instant' }]);
    await service.retryBackorderNow('o1');
    expect(stored.status).toBe(ArticleOrderStatus.CONFIRMED);
  });

  it('keeps a backorder backordered while the customer is at the cap of unconfirmed orders', async () => {
    reservations.shortages.mockResolvedValueOnce([{ articleId: 'a1', name: 'Router', allowBackorders: true }]);
    await service.place('u1', { ...dto, autoBackorder: true });
    ordersRepository.countUnconfirmedOrders.mockResolvedValue(5);

    await service.retryBackorder('o1');
    expect(stored.status).toBe(ArticleOrderStatus.BACKORDERED);
    expect(invoiceIssuance.issueDraft).not.toHaveBeenCalled();
  });

  it('marks confirmed orders shipped once every line is in a dispatched shipment', async () => {
    await service.place('u1', dto);
    withdrawalRequests.findForArticleOrders.mockResolvedValueOnce([
      { status: InventoryWithdrawalRequestStatus.PENDING },
    ]);
    await service.syncFulfilment('o1');
    expect(stored.status).toBe(ArticleOrderStatus.CONFIRMED);

    // Accepted = withdrawn: still confirmed until the goods ship.
    withdrawalRequests.findForArticleOrders.mockResolvedValueOnce([
      { status: InventoryWithdrawalRequestStatus.ACCEPTED, shipmentId: null },
    ]);
    await service.syncFulfilment('o1');
    expect(stored.status).toBe(ArticleOrderStatus.CONFIRMED);

    // In an open shipment: still confirmed.
    withdrawalRequests.findForArticleOrders.mockResolvedValueOnce([
      { status: InventoryWithdrawalRequestStatus.ACCEPTED, shipmentId: 'shp1' },
    ]);
    shipmentsRepository.findByIds.mockResolvedValueOnce([{ id: 'shp1', status: 'open' }]);
    await service.syncFulfilment('o1');
    expect(stored.status).toBe(ArticleOrderStatus.CONFIRMED);

    withdrawalRequests.findForArticleOrders.mockResolvedValueOnce([
      { status: InventoryWithdrawalRequestStatus.ACCEPTED, shipmentId: 'shp1' },
    ]);
    shipmentsRepository.findByIds.mockResolvedValueOnce([{ id: 'shp1', status: 'shipped' }]);
    await service.syncFulfilment('o1');
    expect(stored.status).toBe(ArticleOrderStatus.SHIPPED);
  });

  it('shows shipped lines once their shipment left', async () => {
    await service.place('u1', dto);
    stored = {
      ...stored,
      lines: stored.lines.map((line: Record<string, unknown>) => ({ ...line, withdrawalRequestId: 'req1' })),
    };
    withdrawalRequests.findForArticleOrders.mockResolvedValueOnce([
      { id: 'req1', status: InventoryWithdrawalRequestStatus.ACCEPTED, shipmentId: 'shp1' },
    ]);
    shipmentsRepository.findByIds.mockResolvedValueOnce([{ id: 'shp1', status: 'delivered' }]);

    const order = await service.get('o1', 'u1');

    expect(order.lines[0]?.fulfillmentStatus).toBe('shipped');
  });

  it('previews the cart with the taxes of the future invoice', async () => {
    const preview = await service.preview('u1', dto);

    expect(preview).toEqual(
      expect.objectContaining({
        currency: 'EUR',
        subtotalNet: 199,
        totalGross: preview.subtotalNet + preview.taxTotal,
        lines: [
          expect.objectContaining({
            articleId: 'a1',
            quantity: 2,
            unitPriceNet: 99.5,
            lineNet: 199,
            stockStatus: 'in_stock',
          }),
        ],
      }),
    );
    expect(preview.taxBreakdown.length).toBeGreaterThan(0);
    expect(ordersRepository.insert).not.toHaveBeenCalled();
    await expect(service.preview('u1', { lines: [{ articleId: 'a1', quantity: 4 }] })).rejects.toThrow('At most 3');

    // Status for the requested quantity: 3 available, so 3 is in stock and more would need a backorder.
    reservations.positions.mockResolvedValueOnce(
      new Map([['a1', { available: 2, minimumStock: 0, allowBackorders: true }]]),
    );
    expect((await service.preview('u1', { lines: [{ articleId: 'a1', quantity: 3 }] })).lines[0]?.stockStatus).toBe(
      'backorder',
    );
  });

  describe('shipping', () => {
    const quotes = { quote: jest.fn(), assertShippable: jest.fn() };
    const withShipping = new ArticleOrdersService(
      dataSource as never,
      ordersRepository as never,
      catalog as never,
      reservations as never,
      deliveryAddresses as never,
      withdrawalRequests as never,
      invoiceService as never,
      invoiceIssuance as never,
      customerProfiles as never,
      numberSequences as never,
      { findByIdForTenant: jest.fn().mockResolvedValue({ email: 'c@example.com' }) } as never,
      notifications as never,
      { log: jest.fn() } as never,
      new TaxCalculationService(new TaxRateConfigService()),
      taxContext as never,
      shipmentsRepository as never,
      undefined,
      undefined,
      quotes as never,
    );

    it('quotes shipping to the order address, freezes it on the order and bills it as its own line', async () => {
      catalog.sellableArticles.mockResolvedValue(sellable({ ...article, weightKg: '1.5' } as typeof article));
      quotes.quote.mockResolvedValue({ status: 'charged', net: 4.9, zoneName: 'Domestic', zoneId: 'z1', rateId: 'r1' });

      const order = await withShipping.place('u1', dto);

      expect(quotes.quote).toHaveBeenCalledWith({ currency: 'EUR', country: 'DE', weightKg: 3, goodsNet: 199 });
      expect(order.shippingNet).toBe(4.9);
      expect(invoiceService.createDraft).toHaveBeenCalledWith(
        expect.objectContaining({
          lineInputs: [
            expect.objectContaining({ inventoryArticleId: 'a1' }),
            { description: 'Shipping', quantity: 1, unitPriceNet: 4.9, taxCategory: 'standard', lineKind: 'shipping' },
          ],
        }),
      );
    });

    it('bills nothing for free shipping and refuses goods that cannot be shipped', async () => {
      quotes.quote.mockResolvedValue({ status: 'free', net: 0, zoneName: 'Domestic', zoneId: 'z1', rateId: null });

      const order = await withShipping.place('u1', dto);

      expect(order.shippingNet).toBeNull();
      expect(invoiceService.createDraft.mock.calls[0][0].lineInputs).toHaveLength(1);

      jest.clearAllMocks();
      quotes.quote.mockResolvedValue({
        status: 'unavailable',
        net: 0,
        reason: 'country',
        message: 'We do not ship goods to this country',
      });
      quotes.assertShippable.mockImplementation(() => {
        throw new BadRequestException('We do not ship goods to this country');
      });

      await expect(withShipping.place('u1', dto)).rejects.toThrow('We do not ship goods to this country');
      expect(ordersRepository.insert).not.toHaveBeenCalled();
      quotes.assertShippable.mockReset();
    });
  });

  describe('promotions', () => {
    const calls: string[] = [];
    const promotionRedemptions = {
      redeemForArticleOrder: jest.fn(),
      cancelForArticleOrder: jest.fn(),
    };
    const discountLine = {
      description: 'Promotion SHOP (credit)',
      quantity: 1,
      unitPriceNet: -10,
      taxCategory: 'standard',
    };
    const promotionApplications = {
      calculateArticleOrderPromotions: jest.fn(),
      commitRedemptionUpdatesWithRollback: jest.fn(),
      rollbackRedemptionUpdates: jest.fn(),
      revertPromotionApplicationsForInvoice: jest.fn(),
    };
    const withPromotions = new ArticleOrdersService(
      dataSource as never,
      ordersRepository as never,
      catalog as never,
      reservations as never,
      deliveryAddresses as never,
      withdrawalRequests as never,
      invoiceService as never,
      invoiceIssuance as never,
      customerProfiles as never,
      numberSequences as never,
      { findByIdForTenant: jest.fn().mockResolvedValue({ email: 'c@example.com' }) } as never,
      notifications as never,
      { log: jest.fn() } as never,
      new TaxCalculationService(new TaxRateConfigService()),
      taxContext as never,
      shipmentsRepository as never,
      promotionRedemptions as never,
      promotionApplications as never,
    );
    const updates = [{ redemptionId: 'red-1', remainingAmountNet: 0, status: 'exhausted' }];
    const rollback = [{ redemptionId: 'red-1', previousRemainingAmountNet: 10, previousStatus: 'active' }];

    beforeEach(() => {
      calls.length = 0;
      promotionRedemptions.redeemForArticleOrder.mockImplementation(async (_u: string, code: string) => {
        calls.push(`redeem:${code}`);

        if (code === 'GONE') {
          throw new BadRequestException('Invalid or expired promotion code');
        }

        return {};
      });
      promotionRedemptions.cancelForArticleOrder.mockResolvedValue(undefined);
      promotionApplications.calculateArticleOrderPromotions.mockImplementation(async () => {
        calls.push('calculate');

        return {
          discountLines: [discountLine],
          applications: [{ redemptionId: 'red-1', amountAppliedNet: 10, periodsConsumed: 0, description: 'x' }],
          redemptionUpdates: updates,
        };
      });
      promotionApplications.commitRedemptionUpdatesWithRollback.mockResolvedValue(rollback);
      promotionApplications.rollbackRedemptionUpdates.mockResolvedValue(undefined);
      promotionApplications.revertPromotionApplicationsForInvoice.mockResolvedValue(undefined);
    });

    it('redeems the codes before the instant confirmation and discounts the invoice', async () => {
      const result = await withPromotions.placeWithPromotions('u1', dto, [
        { code: 'SHOP', articleIds: ['a1'] },
        { code: 'GONE', articleIds: ['a1'] },
      ]);

      expect(result.order.status).toBe(ArticleOrderStatus.CONFIRMED);
      // Undiscounted net of the lines; the invoice carries the discount.
      expect(result.order.totalNet).toBe(199);
      expect(result.lostPromotionCodes).toEqual(['GONE']);
      expect(calls).toEqual(['redeem:SHOP', 'redeem:GONE', 'calculate']);
      expect(promotionRedemptions.redeemForArticleOrder).toHaveBeenCalledWith('u1', 'SHOP', 'o1', ['a1'], 'EUR');
      expect(promotionApplications.calculateArticleOrderPromotions).toHaveBeenCalledWith({
        articleOrderId: 'o1',
        currency: 'EUR',
        language: 'en',
        lines: [{ articleId: 'a1', lineNet: 199, taxCategory: 'standard' }],
      });
      expect(promotionApplications.commitRedemptionUpdatesWithRollback).toHaveBeenCalledWith(updates);
      expect(invoiceService.createDraft).toHaveBeenCalledWith(
        expect.objectContaining({
          lineInputs: [expect.objectContaining({ inventoryArticleId: 'a1' }), discountLine],
          promotionApplications: [expect.objectContaining({ redemptionId: 'red-1', amountAppliedNet: 10 })],
        }),
      );
    });

    it('place delegates without codes', async () => {
      const order = await withPromotions.place('u1', dto);

      expect(order.status).toBe(ArticleOrderStatus.CONFIRMED);
      expect(promotionRedemptions.redeemForArticleOrder).not.toHaveBeenCalled();
    });

    it('redeems codes for backordered orders too (invoiced once the backorder is fulfilled)', async () => {
      reservations.shortages.mockResolvedValue([
        { articleId: 'a1', name: 'Router', requested: 2, available: 0, allowBackorders: true },
      ]);

      const result = await withPromotions.placeWithPromotions('u1', { ...dto, autoBackorder: true }, [
        { code: 'SHOP', articleIds: ['a1'] },
      ]);

      expect(result.order.status).toBe(ArticleOrderStatus.BACKORDERED);
      expect(result.lostPromotionCodes).toEqual([]);
      expect(promotionApplications.calculateArticleOrderPromotions).not.toHaveBeenCalled();
    });

    it('gives the discount back when the draft cannot be created', async () => {
      invoiceService.createDraft.mockRejectedValueOnce(new Error('draft failed'));

      const result = await withPromotions.placeWithPromotions('u1', dto, [{ code: 'SHOP', articleIds: ['a1'] }]);

      expect(result.order.status).toBe(ArticleOrderStatus.PENDING_CONFIRMATION);
      expect(promotionApplications.rollbackRedemptionUpdates).toHaveBeenCalledWith(rollback);
    });

    it('gives the discount back when issuing fails and the draft is discarded', async () => {
      invoiceIssuance.issueDraft.mockRejectedValueOnce(new Error('Billing issuer is not configured'));

      await withPromotions.placeWithPromotions('u1', dto, [{ code: 'SHOP', articleIds: ['a1'] }]);

      expect(promotionApplications.revertPromotionApplicationsForInvoice).toHaveBeenCalledWith('draft1');
      expect(invoiceService.discardDraft).toHaveBeenCalledWith('draft1');
    });

    it('cancels the redemptions of cancelled and declined orders', async () => {
      catalog.sellableArticles.mockResolvedValue(sellable({ ...article, orderHandling: OrderHandling.CONFIRMATION }));
      await withPromotions.placeWithPromotions('u1', dto, [{ code: 'SHOP', articleIds: ['a1'] }]);
      await withPromotions.cancel('o1', 'u1');

      expect(promotionRedemptions.cancelForArticleOrder).toHaveBeenCalledWith('o1');

      promotionRedemptions.cancelForArticleOrder.mockClear();
      await withPromotions.placeWithPromotions('u1', dto, [{ code: 'SHOP', articleIds: ['a1'] }]);
      await withPromotions.decline('o1', 'admin1');

      expect(promotionRedemptions.cancelForArticleOrder).toHaveBeenCalledWith('o1');
    });
  });
});
