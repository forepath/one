import { InvoiceStatus } from '../../constants/invoice-status.constants';
import { SettlementSource, SettlementType } from '../../constants/settlement.constants';
import { DunningCloseReason, DunningStatus } from '../constants/dunning.constants';

import { DunningSettlementListener } from './dunning-settlement.listener';

describe('DunningSettlementListener', () => {
  const charges = { compute: jest.fn() };
  const store = { save: jest.fn(), close: jest.fn() };
  const enqueuer = { enqueueInvoice: jest.fn().mockResolvedValue(undefined) };
  const listener = new DunningSettlementListener(charges as never, store as never, enqueuer as never);
  let dunningCase: Record<string, unknown> | null;
  let settlementRows: Array<Record<string, unknown>> = [];
  const manager = {
    getRepository: jest.fn(() => ({
      createQueryBuilder: () => ({
        where: () => ({ setLock: () => ({ getOne: async () => dunningCase }) }),
      }),
      find: async () => settlementRows,
    })),
  };
  const payment = { id: 's1', type: SettlementType.PAYMENT, occurredAt: new Date('2026-09-01T10:00:00Z') };

  beforeEach(() => {
    jest.clearAllMocks();
    settlementRows = [];
    dunningCase = {
      id: 'c1',
      tenantId: 't1',
      invoiceId: 'i1',
      status: DunningStatus.ACTIVE,
      chargesCollected: 0,
      chargesWaivedAt: null,
      servicesSuspendedAt: null,
    };
  });

  it('ignores invoices without a case', async () => {
    dunningCase = null;
    const apply = jest.fn();

    await listener.afterInvoiceSettlement({
      manager: manager as never,
      settlement: payment as never,
      invoice: { id: 'i1', balanceDue: -10, status: InvoiceStatus.PAID } as never,
      apply,
    });

    expect(apply).not.toHaveBeenCalled();
    expect(store.save).not.toHaveBeenCalled();
  });

  it('allocates an overpayment to fees first, then interest, and closes the case', async () => {
    charges.compute.mockReturnValue({ interest: 8, interestOpen: 8, feesOpen: 3, open: 11 });
    const apply = jest
      .fn()
      .mockResolvedValueOnce({ document: { id: 'i1', balanceDue: -7, status: InvoiceStatus.PAID } })
      .mockResolvedValueOnce({ document: { id: 'i1', balanceDue: 0, status: InvoiceStatus.PAID } });

    await listener.afterInvoiceSettlement({
      manager: manager as never,
      settlement: payment as never,
      invoice: { id: 'i1', balanceDue: -10, status: InvoiceStatus.PAID, currency: 'EUR' } as never,
      apply,
    });

    expect(apply).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        type: SettlementType.DUNNING_CHARGE,
        amount: 3,
        source: SettlementSource.DUNNING,
        sourceRef: 'dunning:s1:charge',
      }),
    );
    expect(apply).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ type: SettlementType.DEFAULT_INTEREST, amount: 7, sourceRef: 'dunning:s1:interest' }),
    );
    expect(dunningCase?.['chargesCollected']).toBe(10);
    expect(store.close).toHaveBeenCalledWith(dunningCase, DunningCloseReason.PAID, manager);
    expect(enqueuer.enqueueInvoice).toHaveBeenCalledWith({ tenantId: 't1', invoiceId: 'i1' }, { delayMs: 5000 });
  });

  it('keeps the case open for partial payments and does not allocate', async () => {
    const apply = jest.fn();

    await listener.afterInvoiceSettlement({
      manager: manager as never,
      settlement: payment as never,
      invoice: { id: 'i1', balanceDue: 40, status: InvoiceStatus.PARTIALLY_PAID } as never,
      apply,
    });

    expect(apply).not.toHaveBeenCalled();
    expect(store.close).not.toHaveBeenCalled();
    expect(store.save).toHaveBeenCalled();
    expect(enqueuer.enqueueInvoice).not.toHaveBeenCalled();
  });

  it('does not collect waived charges and leaves collection cases to the collection service', async () => {
    dunningCase = { ...dunningCase, status: DunningStatus.IN_COLLECTION, chargesWaivedAt: new Date() };
    const apply = jest.fn();

    await listener.afterInvoiceSettlement({
      manager: manager as never,
      settlement: payment as never,
      invoice: { id: 'i1', balanceDue: -5, status: InvoiceStatus.PAID } as never,
      apply,
    });

    expect(apply).not.toHaveBeenCalled();
    expect(store.close).not.toHaveBeenCalled();
  });

  it('takes collected charges back when the overpaying payment is reversed (interest first)', async () => {
    dunningCase = { ...dunningCase, status: DunningStatus.CLOSED, chargesCollected: 10 };
    settlementRows = [
      { type: SettlementType.PAYMENT, amount: '110' },
      { type: SettlementType.DUNNING_CHARGE, amount: '4' },
      { type: SettlementType.DEFAULT_INTEREST, amount: '6' },
      { type: SettlementType.PAYMENT_REVERSAL, amount: '110' },
    ];
    const apply = jest
      .fn()
      .mockResolvedValueOnce({ document: { id: 'i1', balanceDue: 104, status: InvoiceStatus.OVERDUE } })
      .mockResolvedValueOnce({ document: { id: 'i1', balanceDue: 100, status: InvoiceStatus.OVERDUE } });

    await listener.afterInvoiceSettlement({
      manager: manager as never,
      settlement: {
        id: 'r1',
        type: SettlementType.PAYMENT_REVERSAL,
        occurredAt: new Date('2026-09-05T10:00:00Z'),
      } as never,
      invoice: { id: 'i1', balanceDue: 110, totalGross: 100, status: InvoiceStatus.OVERDUE, currency: 'EUR' } as never,
      apply,
    });

    expect(apply).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        type: SettlementType.INTEREST_REVERSAL,
        amount: 6,
        sourceRef: 'dunning-reversal:r1:interest',
      }),
    );
    expect(apply).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        type: SettlementType.DUNNING_CHARGE_REVERSAL,
        amount: 4,
        sourceRef: 'dunning-reversal:r1:charge',
      }),
    );
    expect(dunningCase?.['chargesCollected']).toBe(0);
    // The reopened principal resumes dunning through the follow-up sync.
    expect(enqueuer.enqueueInvoice).toHaveBeenCalled();
  });

  it('keeps charges a refund of real customer credit leaves covered', async () => {
    dunningCase = { ...dunningCase, status: DunningStatus.CLOSED, chargesCollected: 10 };
    settlementRows = [
      { type: SettlementType.PAYMENT, amount: '120' },
      { type: SettlementType.DUNNING_CHARGE, amount: '10' },
      { type: SettlementType.REFUND, amount: '10' },
    ];
    const apply = jest.fn();

    await listener.afterInvoiceSettlement({
      manager: manager as never,
      settlement: { id: 'f1', type: SettlementType.REFUND, occurredAt: new Date() } as never,
      invoice: { id: 'i1', balanceDue: 0, totalGross: 100, status: InvoiceStatus.PAID } as never,
      apply,
    });

    expect(apply).not.toHaveBeenCalled();
  });
});
