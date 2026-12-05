import { InvoiceStatus } from '../constants/invoice-status.constants';
import { SettlementDocumentType, SettlementSource, SettlementType } from '../constants/settlement.constants';
import { DocumentSettlementEntity } from '../entities/document-settlement.entity';

import { DocumentSettlementService, type ApplySettlementInput } from './document-settlement.service';

/** In-memory manager: one document and its settlement rows. */
function createManager(document: Record<string, unknown>, existing: Array<Record<string, unknown>> = []) {
  const settlements = [...existing];
  const documentRepo = {
    createQueryBuilder: () => {
      const qb = {
        where: () => qb,
        setLock: () => qb,
        getOne: async () => document,
      };

      return qb;
    },
    update: jest.fn(async (_id: string, patch: Record<string, unknown>) => Object.assign(document, patch)),
    findOne: jest.fn(async () => document),
  };
  const settlementRepo = {
    findOne: jest.fn(async () => null),
    create: (row: Record<string, unknown>) => row,
    save: jest.fn(async (row: Record<string, unknown>) => {
      const saved = { id: `s-${settlements.length + 1}`, ...row };

      settlements.push(saved);

      return saved;
    }),
    find: jest.fn(async () => settlements),
  };

  return {
    getRepository: (entity: unknown) => (entity === DocumentSettlementEntity ? settlementRepo : documentRepo),
  };
}

describe('DocumentSettlementService webhooks', () => {
  const publisher = {
    publishInvoice: jest.fn(),
    publishPayment: jest.fn(),
    publishSupplierInvoicePaid: jest.fn(),
    publishSupplierInvoiceUnpaid: jest.fn(),
  };
  const service = new DocumentSettlementService({} as never, undefined, undefined, publisher as never);
  const invoice = (patch: Record<string, unknown> = {}) => ({
    id: 'inv-1',
    userId: 'user-1',
    status: InvoiceStatus.ISSUED,
    currency: 'EUR',
    totalGross: 119,
    balanceDue: 119,
    dueDate: null,
    paidAt: null,
    createdAt: new Date('2026-11-01T00:00:00Z'),
    ...patch,
  });
  const payment = (patch: Partial<ApplySettlementInput> = {}): ApplySettlementInput => ({
    documentType: SettlementDocumentType.INVOICE,
    documentId: 'inv-1',
    type: SettlementType.PAYMENT,
    amount: 119,
    currency: 'EUR',
    occurredAt: new Date('2026-12-01T12:00:00Z'),
    source: SettlementSource.BANK_MATCH,
    sourceRef: 'bank:bt-1:inv-1',
    bankTransactionId: 'bt-1',
    webhook: { source: 'bank_match', bankTransactionId: 'bt-1', matchMode: 'auto', tenantId: 'tenant-a' },
    ...patch,
  });

  beforeEach(() => jest.clearAllMocks());

  it('publishes payment.succeeded and invoice.paid for a bank match that settles the invoice', async () => {
    await service.apply(payment(), createManager(invoice()) as never);

    expect(publisher.publishPayment).toHaveBeenCalledWith(
      'payment.succeeded',
      expect.objectContaining({ id: 'inv-1', status: InvoiceStatus.PAID }),
      expect.objectContaining({ source: 'bank_match', bankTransactionId: 'bt-1', matchMode: 'auto', amount: 119 }),
    );
    expect(publisher.publishInvoice).toHaveBeenCalledWith(
      'invoice.paid',
      expect.objectContaining({ id: 'inv-1', status: InvoiceStatus.PAID }),
      { source: 'bank_match', bankTransactionId: 'bt-1', matchMode: 'auto' },
    );
  });

  it('publishes only payment.succeeded for a partial payment', async () => {
    await service.apply(payment({ amount: 50 }), createManager(invoice()) as never);

    expect(publisher.publishPayment).toHaveBeenCalledTimes(1);
    expect(publisher.publishInvoice).not.toHaveBeenCalled();
  });

  it('publishes invoice.unpaid when an undone match opens a paid invoice again', async () => {
    const manager = createManager(invoice({ status: InvoiceStatus.PAID, balanceDue: 0 }), [
      { id: 's-0', type: SettlementType.PAYMENT, amount: 119, occurredAt: new Date('2026-12-01T12:00:00Z') },
    ]);

    await service.apply(
      payment({
        type: SettlementType.PAYMENT_REVERSAL,
        sourceRef: 'unmatch:s-0',
        reversesSettlementId: 's-0',
        webhook: { source: 'bank_match', bankTransactionId: 'bt-1', tenantId: null },
      }),
      manager as never,
    );

    expect(publisher.publishInvoice).toHaveBeenCalledWith(
      'invoice.unpaid',
      expect.objectContaining({ status: InvoiceStatus.ISSUED }),
      { source: 'bank_match', bankTransactionId: 'bt-1' },
    );
    expect(publisher.publishPayment).not.toHaveBeenCalled();
  });

  it('publishes supplier_invoice.marked_paid for a supplier invoice paid by bank match', async () => {
    await service.apply(
      payment({ documentType: SettlementDocumentType.SUPPLIER_INVOICE, documentId: 'si-1' }),
      createManager(invoice({ id: 'si-1', supplierId: 'sup-1' })) as never,
    );

    expect(publisher.publishSupplierInvoicePaid).toHaveBeenCalledWith(
      { invoiceId: 'si-1', supplierId: 'sup-1' },
      { source: 'bank_match', bankTransactionId: 'bt-1', matchMode: 'auto' },
    );
    expect(publisher.publishPayment).not.toHaveBeenCalled();
  });

  it('publishes nothing for callers that publish themselves (no webhook context)', async () => {
    await service.apply(payment({ webhook: undefined }), createManager(invoice()) as never);

    expect(publisher.publishPayment).not.toHaveBeenCalled();
    expect(publisher.publishInvoice).not.toHaveBeenCalled();
  });
});
