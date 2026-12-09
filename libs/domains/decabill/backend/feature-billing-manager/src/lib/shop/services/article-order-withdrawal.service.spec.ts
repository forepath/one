import { BadRequestException, ConflictException } from '@nestjs/common';

import { InvoiceStatus } from '../../constants/invoice-status.constants';
import { InventoryWithdrawalRequestStatus } from '../../inventory/constants/inventory.constants';
import { ArticleOrderStatus } from '../constants/shop.constants';

import { ArticleOrderWithdrawalService } from './article-order-withdrawal.service';

describe('ArticleOrderWithdrawalService', () => {
  let order: Record<string, unknown>;
  let requests: Array<{ id: string; status: InventoryWithdrawalRequestStatus; articleOrderId: string }>;
  let invoice: Record<string, unknown> | null;
  let ordersRepository: Record<string, jest.Mock>;
  let articleOrders: { get: jest.Mock };
  let withdrawalRequests: { findForArticleOrders: jest.Mock; cancelPendingFor: jest.Mock };
  let invoiceService: { discardDraft: jest.Mock; voidInvoice: jest.Mock };
  let invoicesRepository: { findById: jest.Mock };
  let withdrawalRefund: { applyArticleOrderWithdrawalCredit: jest.Mock };
  let notifications: { publish: jest.Mock };
  let auditLog: { log: jest.Mock };
  let reservations: { withReservationLock: jest.Mock };
  let redemptions: { cancelForArticleOrder: jest.Mock };
  let service: ArticleOrderWithdrawalService;

  beforeEach(() => {
    order = {
      id: 'o1',
      orderNumber: 'ORD-2026-00001',
      userId: 'u1',
      status: ArticleOrderStatus.CONFIRMED,
      invoiceId: 'inv1',
      lines: [{ articleId: 'a1', taxCategory: 'standard' }],
    };
    requests = [{ id: 'r1', status: InventoryWithdrawalRequestStatus.PENDING, articleOrderId: 'o1' }];
    invoice = { id: 'inv1', status: InvoiceStatus.ISSUED, totalGross: '119', balanceDue: '119', userId: 'u1' };
    ordersRepository = {
      findByIdOrThrow: jest.fn(async () => ({ ...order })),
      transition: jest.fn(async () => true),
      update: jest.fn(),
    };
    articleOrders = { get: jest.fn(async () => ({ id: 'o1', userId: 'u1', status: 'withdrawn', lines: [] })) };
    withdrawalRequests = {
      findForArticleOrders: jest.fn(async () => requests),
      cancelPendingFor: jest.fn(async () => {
        requests = requests.map((request) =>
          request.status === InventoryWithdrawalRequestStatus.PENDING
            ? { ...request, status: InventoryWithdrawalRequestStatus.CANCELLED }
            : request,
        );
      }),
    };
    invoiceService = { discardDraft: jest.fn(), voidInvoice: jest.fn() };
    invoicesRepository = { findById: jest.fn(async () => invoice) };
    withdrawalRefund = {
      applyArticleOrderWithdrawalCredit: jest.fn(async () => ({
        refundGross: 119,
        creditNoteNumbers: ['CN-1'],
        paymentRefundStatus: 'succeeded',
      })),
    };
    notifications = { publish: jest.fn() };
    auditLog = { log: jest.fn() };
    reservations = { withReservationLock: jest.fn(async (fn: () => Promise<unknown>) => fn()) };
    redemptions = { cancelForArticleOrder: jest.fn() };
    service = new ArticleOrderWithdrawalService(
      ordersRepository as never,
      articleOrders as never,
      withdrawalRequests as never,
      invoiceService as never,
      invoicesRepository as never,
      withdrawalRefund as never,
      notifications as never,
      auditLog as never,
      reservations as never,
      redemptions as never,
    );
  });

  it('withdraws a confirmed order with an unpaid invoice: claim, cancel requests, void, redemptions, webhook', async () => {
    const result = await service.withdraw('o1', { source: 'customer', customerUserId: 'u1' });

    expect(ordersRepository['findByIdOrThrow']).toHaveBeenCalledWith('o1', 'u1');
    expect(ordersRepository['transition']).toHaveBeenCalledWith(
      'o1',
      [ArticleOrderStatus.PENDING_CONFIRMATION, ArticleOrderStatus.BACKORDERED, ArticleOrderStatus.CONFIRMED],
      expect.objectContaining({ status: ArticleOrderStatus.WITHDRAWN, withdrawnAt: expect.any(Date) }),
    );
    expect(withdrawalRequests.cancelPendingFor).toHaveBeenCalledWith({ articleOrderId: 'o1' }, 'Order withdrawn');
    expect(invoiceService.voidInvoice).toHaveBeenCalledWith(
      'inv1',
      null,
      undefined,
      expect.objectContaining({ articleOrderId: 'o1' }),
      expect.anything(),
    );
    expect(withdrawalRefund.applyArticleOrderWithdrawalCredit).not.toHaveBeenCalled();
    expect(redemptions.cancelForArticleOrder).toHaveBeenCalledWith('o1');
    expect(notifications.publish).toHaveBeenCalledWith('article_order.withdrawn', expect.anything(), 'u1');
    expect(result.withdrawalResult).toEqual({ invoiceOutcome: 'voided', paymentRefundStatus: 'not_applicable' });
  });

  it('credits a paid invoice in full and refunds the payment (like plan withdrawals)', async () => {
    invoice = { ...invoice, status: InvoiceStatus.PAID, balanceDue: '0' };

    const result = await service.withdraw('o1', { source: 'public' });

    expect(invoiceService.voidInvoice).not.toHaveBeenCalled();
    expect(withdrawalRefund.applyArticleOrderWithdrawalCredit).toHaveBeenCalledWith(
      expect.objectContaining({ orderId: 'o1', orderNumber: 'ORD-2026-00001', taxCategoryByArticle: expect.any(Map) }),
    );
    expect(result.withdrawalResult).toEqual({
      invoiceOutcome: 'credited',
      refundGross: 119,
      creditNoteNumbers: ['CN-1'],
      paymentRefundStatus: 'succeeded',
    });
  });

  it('credits a partly paid invoice too', async () => {
    invoice = { ...invoice, balanceDue: '50' };

    expect((await service.withdraw('o1', { source: 'customer' })).withdrawalResult.invoiceOutcome).toBe('credited');
  });

  it('discards a draft and needs nothing for orders without an invoice', async () => {
    invoice = { ...invoice, status: InvoiceStatus.DRAFT };
    expect((await service.withdraw('o1', { source: 'customer' })).withdrawalResult.invoiceOutcome).toBe('discarded');
    expect(invoiceService.discardDraft).toHaveBeenCalledWith('inv1');

    order = { ...order, status: ArticleOrderStatus.BACKORDERED, invoiceId: null };
    expect((await service.withdraw('o1', { source: 'customer' })).withdrawalResult.invoiceOutcome).toBe('none');
  });

  it('refuses once fulfilment started (an article was taken from stock)', async () => {
    requests = [{ id: 'r1', status: InventoryWithdrawalRequestStatus.ACCEPTED, articleOrderId: 'o1' }];

    await expect(service.withdraw('o1', { source: 'customer' })).rejects.toBeInstanceOf(BadRequestException);
    expect(ordersRepository['transition']).not.toHaveBeenCalled();
  });

  it('refuses closed orders', async () => {
    order = { ...order, status: ArticleOrderStatus.WITHDRAWN };

    await expect(service.withdraw('o1', { source: 'customer' })).rejects.toThrow('closed');
  });

  it('answers 409 when the order changed in the meantime (claim lost)', async () => {
    ordersRepository['transition'].mockResolvedValue(false);

    await expect(service.withdraw('o1', { source: 'customer' })).rejects.toBeInstanceOf(ConflictException);
    expect(withdrawalRequests.cancelPendingFor).not.toHaveBeenCalled();
  });

  it('keeps the withdrawal when the invoice cannot be settled and audits it for an administrator', async () => {
    invoiceService.voidInvoice.mockRejectedValue(new Error('void failed'));

    const result = await service.withdraw('o1', { source: 'admin', adminUserId: 'admin-1', note: 'letter' });

    expect(result.withdrawalResult).toEqual({ invoiceOutcome: 'none', paymentRefundStatus: 'failed' });
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({ process: 'article_order.withdraw_invoice_failed', level: 'warn' }),
    );
    expect(ordersRepository['transition']).toHaveBeenCalledWith(
      'o1',
      expect.anything(),
      expect.objectContaining({ decidedByUserId: 'admin-1', decisionNote: 'letter' }),
    );
  });

  it('audits goods that were taken from stock in the same moment', async () => {
    withdrawalRequests.cancelPendingFor.mockImplementation(async () => {
      requests = [{ id: 'r1', status: InventoryWithdrawalRequestStatus.ACCEPTED, articleOrderId: 'o1' }];
    });

    await service.withdraw('o1', { source: 'customer' });

    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({ process: 'article_order.withdrawn_with_withdrawn_goods' }),
    );
  });
});
