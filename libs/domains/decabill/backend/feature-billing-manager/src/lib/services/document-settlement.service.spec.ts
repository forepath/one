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
  const service = new DocumentSettlementService(
    {} as never,
    undefined,
    undefined,
    publisher as never,
    publisher as never,
    publisher as never,
  );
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

describe('DocumentSettlementService balances', () => {
  const at = new Date('2027-01-05T00:00:00Z');
  /** Several invoices with their settlement rows, as the database keeps them. */
  const setup = (...invoices: Array<Record<string, any>>) => {
    const documents = invoices.map((invoice) => ({
      userId: 'user-1',
      status: InvoiceStatus.ISSUED,
      currency: 'EUR',
      balanceDue: invoice.totalGross,
      dueDate: null,
      paidAt: null,
      ...invoice,
    })) as any[];
    const rows: any[] = [];
    const matching = (where: any) => rows.filter((row) => Object.keys(where).every((key) => row[key] === where[key]));
    const manager: any = {
      getRepository: (entity: unknown) =>
        entity === DocumentSettlementEntity
          ? {
              findOne: async ({ where }: any) => matching(where)[0] ?? null,
              find: async ({ where }: any) => matching(where),
              create: (row: any) => row,
              save: async (row: any) => {
                rows.push({ id: `s-${rows.length + 1}`, ...row });

                return rows[rows.length - 1];
              },
            }
          : {
              createQueryBuilder: () => {
                let params: any = {};
                const add = (_sql: string, values: any = {}) => {
                  params = { ...params, ...values };

                  return qb;
                };
                const qb: any = {
                  where: add,
                  andWhere: add,
                  orderBy: () => qb,
                  setLock: () => qb,
                  getOne: async () => documents.find(({ id }) => id === params.id) ?? null,
                  getMany: async () =>
                    documents.filter(
                      (row) =>
                        row.userId === params.userId &&
                        row.id !== params.id &&
                        row.balanceDue < 0 &&
                        row.currency === params.currency &&
                        params.statuses.includes(row.status),
                    ),
                };

                return qb;
              },
              update: async (id: string, patch: any) =>
                Object.assign(
                  documents.find((row) => row.id === id),
                  patch,
                ),
            },
    };

    manager.transaction = async (work: any) => await work(manager);

    const service = new DocumentSettlementService(manager);
    const settle = async (documentId: string, type: SettlementType, amount: number, sourceRef: string, rest = {}) =>
      await service.apply({
        documentType: SettlementDocumentType.INVOICE,
        documentId,
        type,
        amount,
        occurredAt: at,
        source: SettlementSource.MANUAL,
        sourceRef,
        ...rest,
      } as ApplySettlementInput);

    return { service, manager, rows, settle, of: (id: string) => documents.find((row) => row.id === id) };
  };

  it('a repeated payment is counted once', async () => {
    const { settle, of, rows } = setup({ id: 'a', totalGross: 119 });

    await expect(settle('a', SettlementType.PAYMENT, 50, 'pay-1')).resolves.toMatchObject({
      created: true,
      becameSettled: false,
    });
    await expect(settle('a', SettlementType.PAYMENT, 50, 'pay-1')).resolves.toMatchObject({ created: false });
    expect(rows).toHaveLength(1);
    expect(of('a')).toMatchObject({ balanceDue: 69, status: InvoiceStatus.PARTIALLY_PAID });
    await expect(settle('a', SettlementType.PAYMENT, 69, 'pay-2')).resolves.toMatchObject({ becameSettled: true });
    expect(of('a')).toMatchObject({ balanceDue: 0, status: InvoiceStatus.PAID });
  });

  it.each([
    ['nothing', 0, {}, 'positive'],
    ['a negative amount', -5, {}, 'positive'],
    ['no number', Number.NaN, {}, 'positive'],
    ['another currency', 5, { currency: 'USD' }, 'does not match'],
  ])('refuses %s', async (_what, amount, rest, message) => {
    const { settle, rows } = setup({ id: 'a', totalGross: 119 });

    await expect(settle('a', SettlementType.PAYMENT, amount, 'pay', rest)).rejects.toThrow(message);
    expect(rows).toEqual([]);
  });

  it('refuses drafts, voided and unknown invoices', async () => {
    const { settle } = setup(
      { id: 'draft', totalGross: 1, status: InvoiceStatus.DRAFT },
      { id: 'void', totalGross: 1, status: InvoiceStatus.VOID },
    );

    await expect(settle('draft', SettlementType.PAYMENT, 1, 'pay')).rejects.toThrow('Cannot settle');
    await expect(settle('void', SettlementType.PAYMENT, 1, 'pay')).rejects.toThrow('Cannot settle');
    await expect(settle('none', SettlementType.PAYMENT, 1, 'pay')).rejects.toThrow('not found');
  });

  it('customer credit pays the next invoice, never more than there is or than is due', async () => {
    const { service, manager, settle, of, rows } = setup(
      { id: 'old', totalGross: 100 },
      { id: 'older', totalGross: 50 },
      { id: 'dollars', totalGross: 100, currency: 'USD' },
      { id: 'other', totalGross: 100, userId: 'user-2' },
      { id: 'next', totalGross: 90 },
      { id: 'after', totalGross: 60 },
    );

    for (const id of ['old', 'older', 'dollars', 'other']) {
      const total = of(id).totalGross;

      await settle(id, SettlementType.PAYMENT, total, `pay-${id}`);
      await settle(id, SettlementType.CREDIT, total, `credit-${id}`);
    }

    // 150 EUR of credit: 90 for the first invoice, the rest for the second.
    await expect(service.applyAvailableCustomerCredit('next', manager, at)).resolves.toBe(90);
    expect(of('next')).toMatchObject({ balanceDue: 0, status: InvoiceStatus.CREDITED });
    await expect(service.applyAvailableCustomerCredit('next', manager, at)).resolves.toBe(0);
    await expect(service.applyAvailableCustomerCredit('after', manager, at)).resolves.toBe(60);
    expect(of('old').balanceDue + of('older').balanceDue).toBe(0);
    expect(of('dollars').balanceDue).toBe(-100);
    expect(of('other').balanceDue).toBe(-100);

    const sum = (type: SettlementType) =>
      rows.filter((row) => row.type === type).reduce((total, { amount }) => total + amount, 0);

    expect(sum(SettlementType.CREDIT_TRANSFER_IN)).toBe(150);
    expect(sum(SettlementType.CREDIT_TRANSFER_OUT)).toBe(150);
  });

  it('recomputes balance and status from the settlements; drafts stay as they are', async () => {
    const { service, settle, of } = setup(
      { id: 'a', totalGross: 119 },
      { id: 'draft', totalGross: 5, status: InvoiceStatus.DRAFT },
    );

    await settle('a', SettlementType.PAYMENT, 19, 'pay');
    Object.assign(of('a'), { balanceDue: 7, status: InvoiceStatus.PAID, dueDate: '2020-01-01' });
    await service.recompute(SettlementDocumentType.INVOICE, 'a');
    expect(of('a')).toMatchObject({ balanceDue: 100, status: InvoiceStatus.OVERDUE });
    await expect(service.recompute(SettlementDocumentType.INVOICE, 'draft')).resolves.toMatchObject({
      status: InvoiceStatus.DRAFT,
      balanceDue: 5,
    });
  });

  describe('money after a write-off', () => {
    const written = async (total = 1000) => {
      const world = setup({ id: 'a', totalGross: total });

      await world.settle('a', SettlementType.PAYMENT, 100, 'pay-0');
      await world.settle('a', SettlementType.WRITE_OFF, total - 100, 'loss', { source: SettlementSource.COLLECTION });
      expect(world.of('a').balanceDue).toBe(0);

      return { ...world, reversals: () => world.rows.filter(({ type }) => type === SettlementType.WRITE_OFF_REVERSAL) };
    };

    it.each([SettlementType.PAYMENT, SettlementType.CREDIT])(
      '%s takes the loss back, no credit arises',
      async (type) => {
        const { settle, of, reversals } = await written();

        await expect(settle('a', type, 200, 'late')).resolves.toMatchObject({ document: { balanceDue: 0 } });
        expect(of('a')).toMatchObject({ balanceDue: 0, status: InvoiceStatus.PAID });
        expect(reversals()).toEqual([expect.objectContaining({ amount: 200, source: SettlementSource.COLLECTION })]);
        // The same payment again changes nothing.
        await settle('a', type, 200, 'late');
        expect(reversals()).toHaveLength(1);
      },
    );

    it('only what exceeds the loss is credit of the customer', async () => {
      const { settle, of, reversals } = await written();

      await settle('a', SettlementType.PAYMENT, 700, 'late-1');
      await settle('a', SettlementType.PAYMENT, 250, 'late-2');
      expect(reversals().map(({ amount }) => amount)).toEqual([700, 200]);
      expect(of('a').balanceDue).toBe(-50);
    });

    it('is open again when the late payment bounces', async () => {
      const { settle, of } = await written();

      await settle('a', SettlementType.PAYMENT, 200, 'late');
      await settle('a', SettlementType.PAYMENT_REVERSAL, 200, 'bounced');
      expect(of('a').balanceDue).toBe(200);
    });

    it('an invoice that was only written off is written off, one taken back completely is not', async () => {
      const { settle, of } = setup({ id: 'a', totalGross: 100 });

      await settle('a', SettlementType.WRITE_OFF, 100, 'loss');
      expect(of('a').status).toBe(InvoiceStatus.WRITTEN_OFF);
      await settle('a', SettlementType.CREDIT, 100, 'credit');
      expect(of('a')).toMatchObject({ balanceDue: 0, status: InvoiceStatus.CREDITED });
    });
  });
});
