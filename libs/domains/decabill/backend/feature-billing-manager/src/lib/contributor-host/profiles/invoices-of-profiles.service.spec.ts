import { InvoicesOfProfilesService } from './invoices-of-profiles.service';
import { inTenant, pointsOf, rowsByTable, subjectOf } from './testing/records.testing';

describe('InvoicesOfProfilesService', () => {
  const query = jest.fn();
  const invoices = {
    countByUserId: jest.fn(),
    findOpenOverdueByUserId: jest.fn(),
    countBilledSubscriptionInvoicesByUserId: jest.fn(),
    hasAutoPaymentExhaustedByUserId: jest.fn(),
    countWithCollectionByUserId: jest.fn(),
  };
  const service = new InvoicesOfProfilesService({ query } as never, invoices as never);

  beforeEach(() => {
    jest.resetAllMocks();
    invoices.findOpenOverdueByUserId.mockResolvedValue([]);
    invoices.countBilledSubscriptionInvoicesByUserId.mockResolvedValue(0);
    invoices.countWithCollectionByUserId.mockResolvedValue(0);
  });

  it('counts invoices and sums what is open per currency', async () => {
    query.mockImplementation(
      rowsByTable({
        billing_invoices: [{ open: '1', overdue: '1', total: '9', last_at: '2026-10-01T00:00:00Z' }],
        'billing_invoices amounts': [
          { currency: 'EUR', amount: '10.005' },
          { currency: 'USD', amount: '0' },
        ],
      }),
    );

    await expect(inTenant(() => service.countForCustomer({ userId: 'u1' }))).resolves.toEqual({
      openInvoices: 1,
      overdueInvoices: 1,
      totalInvoices: 9,
      openBalance: [{ currency: 'EUR', amount: 10.01 }],
      lastInvoiceAt: new Date('2026-10-01T00:00:00Z'),
    });
    expect(query.mock.calls.every(([, parameters]) => parameters.includes('acme'))).toBe(true);
  });

  it('keeps the currency while positions or invoices are open', async () => {
    const manager = { query: jest.fn(rowsByTable({ billing_open_positions: [{ count: '3' }] })) };

    await expect(service.listCurrencyBlockers('u1', manager as never)).resolves.toEqual([
      { reason: 'open_positions', count: 3 },
      { reason: 'invoices', count: 0 },
    ]);

    const [[positions], [open]] = manager.query.mock.calls;

    expect(positions).toContain('invoice_ref_id IS NULL');
    expect(open).toContain("status NOT IN ('draft', 'void') AND balance_due <> 0");
    expect(query).not.toHaveBeenCalled();
  });

  it('keeps customers with invoices', async () => {
    invoices.countByUserId.mockResolvedValueOnce(1).mockResolvedValueOnce(0);

    await expect(service.findDeletionBlocker(subjectOf('customer'))).resolves.toBe(
      'Cannot delete profile for user with invoices',
    );
    await expect(service.findDeletionBlocker(subjectOf('customer'))).resolves.toBeNull();
    await expect(service.findDeletionBlocker(subjectOf('supplier'))).resolves.toBeNull();
  });

  it('does not count drafts as using a reference', async () => {
    query.mockResolvedValue([]);
    await service.listUsedReferences('u1', [{ kind: 'order', value: 'PO-1' }]);

    expect(query).toHaveBeenCalledWith(expect.stringContaining("status <> 'draft'"), ['u1', ['po-1']]);
  });

  it('trusts customers who were billed for several periods', async () => {
    invoices.countBilledSubscriptionInvoicesByUserId.mockResolvedValue(2);

    expect(pointsOf(await service.listTrustFactors(subjectOf('customer')))).toEqual({ multi_period_tenure: 20 });
    await expect(service.listTrustFactors(subjectOf('employee'))).resolves.toEqual([]);
  });

  it('trusts customers less who do not pay, up to a limit', async () => {
    invoices.findOpenOverdueByUserId.mockResolvedValue([
      ...Array(8).fill({}),
      { dunningStatus: 'active', dunningLevel: 2 },
      { dunningStatus: 'closed', dunningLevel: 3 },
    ]);
    invoices.hasAutoPaymentExhaustedByUserId.mockResolvedValue(true);
    invoices.countWithCollectionByUserId.mockResolvedValue(1);

    const factors = await service.listTrustFactors(subjectOf('customer'));

    expect(pointsOf(factors)).toMatchObject({ overdue_invoices: -75, auto_payment_exhausted: -20 });
    expect(factors.find(({ id }) => id === 'overdue_invoices')?.metadata).toEqual({ count: 10, appliedCount: 5 });
    expect(factors.find(({ id }) => id === 'dunning_level')?.metadata).toMatchObject({ level: 2 });
    expect(factors.find(({ id }) => id === 'collection_cases')?.metadata).toEqual({ count: 1, appliedCount: 1 });
  });
});
