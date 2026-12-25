import { BadRequestException, ConflictException } from '@nestjs/common';

import { ServicePlanArticleMode } from '../../shop/constants/shop.constants';
import {
  InventoryMovementReason,
  InventoryMovementType,
  InventoryWithdrawalRequestKind,
  InventoryWithdrawalRequestSource,
  InventoryWithdrawalRequestStatus,
} from '../constants/inventory.constants';

import { InventoryWithdrawalRequestsService } from './inventory-withdrawal-requests.service';

describe('InventoryWithdrawalRequestsService', () => {
  const manager = {};
  const dataSource = { transaction: jest.fn((run: (em: unknown) => unknown) => run(manager)) };
  const request = {
    id: 'r1',
    tenantId: 'default',
    articleId: 'a1',
    quantity: '3.000',
    status: InventoryWithdrawalRequestStatus.PENDING,
    sourceType: InventoryWithdrawalRequestSource.INVOICE,
    sourceRef: 'invoice-line:l1',
    sourceLabel: 'INV-2026-00001, pos. 1',
    userId: 'cust1',
    invoiceId: 'i1',
    createdAt: new Date(),
  };
  const requestsRepository = {
    findByIdOrThrow: jest.fn(),
    createIfAbsent: jest.fn(),
    lockPending: jest.fn(),
    decide: jest.fn(),
    findAll: jest.fn(),
  };
  const article = { id: 'a1', articleNumber: 'ART-000001', name: 'Widget', ean: null, unit: 'piece' };
  const articlesRepository = {
    findByIdOrThrow: jest.fn(),
    findByIds: jest.fn(),
    stockTotalsFor: jest.fn(),
  };
  const movementsRepository = { findAll: jest.fn().mockResolvedValue({ items: [], total: 0 }) };
  const movementsService = {
    articleTotal: jest.fn().mockResolvedValue(10),
    book: jest.fn(async (_em: unknown, params: Record<string, unknown>) => ({
      id: `m-${params.sourceCompartmentId}`,
      documentNumber: 'WDR-2026-00001',
      ...params,
    })),
    afterCommit: jest.fn(),
  };
  const usersRepository = { findByIdForTenant: jest.fn().mockResolvedValue({ email: 'customer@example.com' }) };
  const customerProfilesRepository = {
    findByUserId: jest.fn().mockResolvedValue({ customerNumber: 'CUS-000001', company: 'ACME' }),
  };
  const realtime = { requestChanged: jest.fn(), articlesChanged: jest.fn() };
  const auditLog = { log: jest.fn() };
  const notifications = { publish: jest.fn() };
  const service = new InventoryWithdrawalRequestsService(
    dataSource as never,
    requestsRepository as never,
    articlesRepository as never,
    movementsRepository as never,
    movementsService as never,
    usersRepository as never,
    customerProfilesRepository as never,
    realtime as never,
    auditLog as never,
    notifications as never,
    {} as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    requestsRepository.findByIdOrThrow.mockResolvedValue(request);
    requestsRepository.lockPending.mockResolvedValue(request);
    articlesRepository.findByIdOrThrow.mockResolvedValue(article);
    articlesRepository.findByIds.mockResolvedValue([article]);
    articlesRepository.stockTotalsFor.mockResolvedValue(new Map([['a1', { totalQuantity: 10, locationCount: 2 }]]));
  });

  it('raises one request per invoice line with an article and never throws', async () => {
    requestsRepository.createIfAbsent.mockResolvedValueOnce(request).mockRejectedValueOnce(new Error('db down'));

    await expect(
      service.raiseForInvoiceLines(
        { id: 'i1', invoiceNumber: 'INV-2026-00001', userId: 'cust1', subscriptionId: null } as never,
        [
          { id: 'l1', position: 0, quantity: '3', inventoryArticleId: 'a1' },
          { id: 'l2', position: 1, quantity: '1', inventoryArticleId: null },
          { id: 'l3', position: 2, quantity: '2', inventoryArticleId: 'a1' },
        ] as never,
      ),
    ).resolves.toBeUndefined();

    expect(requestsRepository.createIfAbsent).toHaveBeenCalledTimes(2);
    expect(requestsRepository.createIfAbsent).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceRef: 'invoice-line:l1',
        sourceLabel: 'INV-2026-00001, pos. 1',
        sourceType: InventoryWithdrawalRequestSource.INVOICE,
        quantity: 3,
      }),
    );
    expect(notifications.publish).toHaveBeenCalledWith('withdrawal_request.created', expect.any(Object), 'cust1');
  });

  it('keys subscription period requests by invoice, subscription and article (idempotent billing runs)', async () => {
    requestsRepository.createIfAbsent.mockResolvedValue(null);

    await service.raiseForSubscriptionPeriod(
      { id: 'i9', invoiceNumber: 'INV-2026-00009', userId: 'cust1' },
      { id: 's1', number: 'SUB-000001' },
      {
        name: 'Plan',
        inventoryArticles: [
          { articleId: 'a1', quantity: 2 },
          { articleId: 'a2', quantity: 0 },
        ],
      },
    );

    expect(requestsRepository.createIfAbsent).toHaveBeenCalledTimes(1);
    expect(requestsRepository.createIfAbsent).toHaveBeenCalledWith(
      expect.objectContaining({ sourceRef: 'subscription-invoice:i9:s1:a1', subscriptionId: 's1' }),
    );
    // Duplicate (null): no notification.
    expect(notifications.publish).not.toHaveBeenCalled();
  });

  it('accepts by booking one fulfilment withdrawal per allocation', async () => {
    await service.accept(
      'r1',
      {
        allocations: [
          { compartmentId: 'cA', quantity: 1 },
          { compartmentId: 'cB', quantity: 2 },
        ],
      },
      'admin1',
    );

    expect(movementsService.book).toHaveBeenCalledTimes(2);
    expect(movementsService.book).toHaveBeenCalledWith(
      manager,
      expect.objectContaining({
        type: InventoryMovementType.WITHDRAWAL,
        reason: InventoryMovementReason.FULFILLMENT,
        withdrawalRequestId: 'r1',
        requestSnapshot: expect.objectContaining({ customerNumber: 'CUS-000001', customerName: 'ACME' }),
      }),
    );
    expect(requestsRepository.decide).toHaveBeenCalledWith(
      manager,
      'r1',
      expect.objectContaining({ status: InventoryWithdrawalRequestStatus.ACCEPTED, decidedByUserId: 'admin1' }),
    );
    expect(movementsService.afterCommit).toHaveBeenCalled();
  });

  it('rejects allocations that do not add up to the requested quantity', async () => {
    await expect(service.accept('r1', { allocations: [{ compartmentId: 'cA', quantity: 2.999 }] })).rejects.toThrow(
      BadRequestException,
    );
    expect(movementsService.book).not.toHaveBeenCalled();
  });

  it('rejects duplicate compartments', async () => {
    await expect(
      service.accept('r1', {
        allocations: [
          { compartmentId: 'cA', quantity: 1 },
          { compartmentId: 'cA', quantity: 2 },
        ],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('refuses decisions on requests that are no longer pending (also under concurrency)', async () => {
    requestsRepository.findByIdOrThrow.mockResolvedValueOnce({
      ...request,
      status: InventoryWithdrawalRequestStatus.REJECTED,
    });

    await expect(service.accept('r1', { allocations: [{ compartmentId: 'cA', quantity: 3 }] })).rejects.toThrow(
      ConflictException,
    );

    requestsRepository.lockPending.mockResolvedValueOnce(null);

    await expect(service.accept('r1', { allocations: [{ compartmentId: 'cA', quantity: 3 }] })).rejects.toThrow(
      ConflictException,
    );
    expect(movementsService.book).not.toHaveBeenCalled();

    requestsRepository.lockPending.mockResolvedValueOnce(null);

    await expect(service.reject('r1', {})).rejects.toThrow(ConflictException);
  });

  it('rejects without moving stock', async () => {
    await service.reject('r1', { note: 'out of stock' }, 'admin1');

    expect(requestsRepository.decide).toHaveBeenCalledWith(
      manager,
      'r1',
      expect.objectContaining({ status: InventoryWithdrawalRequestStatus.REJECTED, decisionNote: 'out of stock' }),
    );
    expect(movementsService.book).not.toHaveBeenCalled();
    expect(notifications.publish).toHaveBeenCalledWith('withdrawal_request.rejected', expect.any(Object), 'cust1');
  });
});

describe('InventoryWithdrawalRequestsService (shop)', () => {
  const manager = {};
  const dataSource = { transaction: jest.fn((run: (em: unknown) => unknown) => run(manager)) };
  const pendingLending = {
    id: 'r2',
    tenantId: 'default',
    articleId: 'a1',
    quantity: '1.000',
    status: InventoryWithdrawalRequestStatus.PENDING,
    kind: InventoryWithdrawalRequestKind.LENDING,
    sourceType: InventoryWithdrawalRequestSource.SUBSCRIPTION,
    sourceRef: 'subscription-activation:s1:a1:lending',
    sourceLabel: 'SUB-000001, Fiber',
    userId: 'cust1',
    subscriptionId: 's1',
    createdAt: new Date(),
  };
  const requestsRepository = {
    findByIdOrThrow: jest.fn(),
    findBySourceRef: jest.fn(),
    createIfAbsent: jest.fn(),
    lockPending: jest.fn(),
    decide: jest.fn(),
    cancelPending: jest.fn(),
  };
  const article = { id: 'a1', articleNumber: 'ART-000001', name: 'Router', ean: null, unit: 'piece' };
  const articlesRepository = {
    findByIdOrThrow: jest.fn().mockResolvedValue(article),
    findByIds: jest.fn().mockResolvedValue([article]),
    stockTotalsFor: jest.fn().mockResolvedValue(new Map()),
  };
  const movementsRepository = { findAll: jest.fn().mockResolvedValue({ items: [], total: 0 }) };
  const movementsService = { articleTotal: jest.fn().mockResolvedValue(5), book: jest.fn(), afterCommit: jest.fn() };
  const lendingsService = {
    lendForRequest: jest.fn(async (_em: unknown, input: Record<string, unknown>) => ({
      lending: { id: `l-${input.sourceCompartmentId}` },
      movement: { id: `m-${input.sourceCompartmentId}`, documentNumber: 'LND-2026-00001' },
      borrower: { userId: 'cust1', name: 'ACME', email: null, customerNumber: null, kind: 'customer' },
    })),
    afterLending: jest.fn(),
  };
  const notifications = { publish: jest.fn() };
  const realtime = { requestChanged: jest.fn(), articlesChanged: jest.fn() };
  const service = new InventoryWithdrawalRequestsService(
    dataSource as never,
    requestsRepository as never,
    articlesRepository as never,
    movementsRepository as never,
    movementsService as never,
    { findByIdForTenant: jest.fn().mockResolvedValue({ email: 'c@example.com' }) } as never,
    { findByUserId: jest.fn().mockResolvedValue(null) } as never,
    realtime as never,
    { log: jest.fn() } as never,
    notifications as never,
    lendingsService as never,
  );
  const address = {
    recipientName: 'Jane Doe',
    addressLine1: 'Main St 1',
    postalCode: '10115',
    city: 'Berlin',
    country: 'DE',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    requestsRepository.findByIdOrThrow.mockResolvedValue(pendingLending);
    requestsRepository.lockPending.mockResolvedValue(pendingLending);
  });

  it('raises once / lending requests on activation and skips per-period articles', async () => {
    requestsRepository.createIfAbsent.mockResolvedValue(null);

    await service.raiseForSubscriptionActivation(
      { id: 's1', number: 'SUB-000001', userId: 'cust1', deliveryAddress: address },
      {
        name: 'Fiber',
        inventoryArticles: [
          { articleId: 'a1', quantity: 1, mode: ServicePlanArticleMode.LENDING },
          { articleId: 'a2', quantity: 2, mode: ServicePlanArticleMode.ONCE },
          { articleId: 'a3', quantity: 5 },
        ],
      },
    );

    expect(requestsRepository.createIfAbsent).toHaveBeenCalledTimes(2);
    expect(requestsRepository.createIfAbsent).toHaveBeenCalledWith(
      expect.objectContaining({
        articleId: 'a1',
        kind: InventoryWithdrawalRequestKind.LENDING,
        sourceRef: 'subscription-activation:s1:a1:lending',
        deliveryAddress: address,
      }),
    );
    expect(requestsRepository.createIfAbsent).toHaveBeenCalledWith(
      expect.objectContaining({ articleId: 'a2', kind: InventoryWithdrawalRequestKind.WITHDRAWAL }),
    );
  });

  it('raises period requests only for per-period articles', async () => {
    requestsRepository.createIfAbsent.mockResolvedValue(null);

    await service.raiseForSubscriptionPeriod(
      { id: 'i1', invoiceNumber: 'INV-1', userId: 'cust1' },
      { id: 's1', number: 'SUB-000001', deliveryAddress: address },
      {
        name: 'Fiber',
        inventoryArticles: [
          { articleId: 'a1', quantity: 1, mode: ServicePlanArticleMode.LENDING },
          { articleId: 'a3', quantity: 5, mode: ServicePlanArticleMode.PER_PERIOD },
        ],
      },
    );

    expect(requestsRepository.createIfAbsent).toHaveBeenCalledTimes(1);
    expect(requestsRepository.createIfAbsent).toHaveBeenCalledWith(
      expect.objectContaining({ articleId: 'a3', deliveryAddress: address }),
    );
  });

  it('raises the articles once per period that begins with the invoice', async () => {
    const plan = { name: 'Fiber', inventoryArticles: [{ articleId: 'a3', quantity: 5 }] };
    const invoice = { id: 'i1', invoiceNumber: 'INV-1', userId: 'cust1' };

    requestsRepository.createIfAbsent.mockResolvedValue(null);
    await service.raiseForSubscriptionPeriod(invoice, { id: 's1' }, plan, 0);
    expect(requestsRepository.createIfAbsent).not.toHaveBeenCalled();

    await service.raiseForSubscriptionPeriod(invoice, { id: 's1' }, plan, 2);
    expect(requestsRepository.createIfAbsent).toHaveBeenCalledWith(expect.objectContaining({ quantity: 10 }));
  });

  it('accepting a lending request opens one lending per compartment and links it', async () => {
    await service.accept(
      'r2',
      { allocations: [{ compartmentId: 'c1', quantity: 1 }], dueDate: '2099-01-01', note: null },
      'admin1',
    );

    expect(lendingsService.lendForRequest).toHaveBeenCalledWith(
      manager,
      expect.objectContaining({
        borrowerUserId: 'cust1',
        sourceCompartmentId: 'c1',
        subscriptionId: 's1',
        withdrawalRequestId: 'r2',
        dueDate: '2099-01-01',
      }),
      'admin1',
    );
    expect(movementsService.book).not.toHaveBeenCalled();
    expect(requestsRepository.decide).toHaveBeenCalledWith(
      manager,
      'r2',
      expect.objectContaining({ status: InventoryWithdrawalRequestStatus.ACCEPTED, lendingId: 'l-c1' }),
    );
    expect(lendingsService.afterLending).toHaveBeenCalledTimes(1);
  });

  it('rejects a due date on withdrawal requests', async () => {
    requestsRepository.findByIdOrThrow.mockResolvedValue({
      ...pendingLending,
      kind: InventoryWithdrawalRequestKind.WITHDRAWAL,
    });

    await expect(
      service.accept('r2', { allocations: [{ compartmentId: 'c1', quantity: 1 }], dueDate: '2099-01-01' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('raises order requests that must succeed and returns them per line', async () => {
    requestsRepository.createIfAbsent
      .mockResolvedValueOnce({ ...pendingLending, id: 'new1', kind: InventoryWithdrawalRequestKind.WITHDRAWAL })
      .mockResolvedValueOnce(null);
    requestsRepository.findBySourceRef.mockResolvedValue({ id: 'existing2' });

    const ids = await service.raiseForArticleOrder(
      { id: 'o1', orderNumber: 'ORD-2026-00001', userId: 'cust1', deliveryAddress: address, invoiceId: 'i1' },
      [
        { id: 'line1', articleId: 'a1', quantity: '2', position: 0 },
        { id: 'line2', articleId: 'a2', quantity: '1', position: 1 },
      ],
    );

    expect(ids).toEqual(
      new Map([
        ['line1', 'new1'],
        ['line2', 'existing2'],
      ]),
    );
    expect(requestsRepository.createIfAbsent).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceType: InventoryWithdrawalRequestSource.ORDER,
        sourceRef: 'order-line:line1',
        articleOrderId: 'o1',
        deliveryAddress: address,
      }),
    );
  });

  it('cancels pending requests of an ended subscription without throwing', async () => {
    requestsRepository.cancelPending.mockResolvedValue([
      { ...pendingLending, status: InventoryWithdrawalRequestStatus.CANCELLED },
    ]);

    await expect(service.cancelPendingFor({ subscriptionId: 's1' }, 'Subscription ended')).resolves.toBe(1);
    expect(notifications.publish).toHaveBeenCalledWith('withdrawal_request.cancelled', expect.any(Object), 'cust1');

    requestsRepository.cancelPending.mockRejectedValue(new Error('db down'));
    await expect(service.cancelPendingFor({ subscriptionId: 's1' }, 'x')).resolves.toBe(0);
  });

  it('notifies decision listeners (order fulfilment tracking)', async () => {
    const listener = jest.fn().mockResolvedValue(undefined);

    service.onDecided(listener);
    requestsRepository.findByIdOrThrow.mockResolvedValue({
      ...pendingLending,
      articleOrderId: 'o1',
      kind: InventoryWithdrawalRequestKind.WITHDRAWAL,
    });
    await service.reject('r2', { note: null });

    expect(listener).toHaveBeenCalledWith(expect.objectContaining({ articleOrderId: 'o1' }));
  });
});
