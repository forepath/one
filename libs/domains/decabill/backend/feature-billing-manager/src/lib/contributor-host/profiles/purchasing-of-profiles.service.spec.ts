import { PurchasingOfProfilesService } from './purchasing-of-profiles.service';
import { inTenant, pointsOf, rowsByTable, subjectOf } from './testing/records.testing';

describe('PurchasingOfProfilesService', () => {
  const query = jest.fn();
  const contracts = { countBySupplierId: jest.fn() };
  const invoices = { countBySupplierId: jest.fn(), trustStatsBySupplierId: jest.fn() };
  const suppliers = { getById: jest.fn(), findInAnyTenant: jest.fn(), countAll: jest.fn() };
  const service = new PurchasingOfProfilesService({ query } as never, contracts as never, invoices as never, suppliers);

  beforeEach(() => {
    jest.resetAllMocks();
    suppliers.getById.mockResolvedValue({ id: 'p1', vatId: 'DE123', country: 'DE' });
  });

  it('counts the invoices and contracts of a supplier', async () => {
    query.mockImplementation(
      rowsByTable({
        billing_supplier_invoices: [{ booked: '4', open: '1', drafts: '2', last_at: null }],
        'billing_supplier_invoices amounts': [{ currency: 'EUR', amount: '5' }],
        'billing_supplier_invoices year': [{ currency: 'EUR', amount: '50' }],
        billing_supplier_contracts: [{ total: '3' }],
      }),
    );

    await expect(inTenant(() => service.countForSupplier('p1'))).resolves.toEqual({
      bookedInvoices: 4,
      openInvoices: 1,
      draftInvoices: 2,
      openBalance: [{ currency: 'EUR', amount: 5 }],
      spendLast12Months: [{ currency: 'EUR', amount: 50 }],
      lastInvoiceAt: null,
      contracts: 3,
    });
  });

  it('keeps suppliers with invoices', async () => {
    invoices.countBySupplierId.mockResolvedValueOnce(2).mockResolvedValueOnce(0);

    await expect(service.findDeletionBlocker(subjectOf('supplier'))).resolves.toBe(
      'Cannot delete supplier with invoices',
    );
    await expect(service.findDeletionBlocker(subjectOf('supplier'))).resolves.toBeNull();
    await expect(service.findDeletionBlocker(subjectOf('customer'))).resolves.toBeNull();
  });

  it('trusts a supplier with a contract and documented invoices', async () => {
    contracts.countBySupplierId.mockResolvedValue(1);
    invoices.trustStatsBySupplierId.mockResolvedValue({
      bookedMonths: 4,
      documented: 9,
      undocumented: 0,
      voided: 0,
      identityMismatches: 0,
    });

    expect(pointsOf(await service.listTrustFactors(subjectOf('supplier')))).toEqual({
      supplier_contract_on_file: 10,
      supplier_tenure: 20,
      supplier_documented_invoices: 25,
    });
    expect(invoices.trustStatsBySupplierId).toHaveBeenCalledWith('p1', { vatId: 'DE123', country: 'DE' });
    await expect(service.listTrustFactors(subjectOf('customer'))).resolves.toEqual([]);
  });

  it('trusts a supplier less whose invoices do not fit, up to a limit', async () => {
    contracts.countBySupplierId.mockResolvedValue(0);
    invoices.trustStatsBySupplierId.mockResolvedValue({
      bookedMonths: 1,
      documented: 0,
      undocumented: 7,
      voided: 5,
      identityMismatches: 3,
    });

    const factors = await service.listTrustFactors(subjectOf('supplier'));

    expect(pointsOf(factors)).toEqual({
      supplier_identity_mismatch: -30,
      supplier_voided_invoices: -30,
      supplier_undocumented_invoices: -25,
    });
    expect(factors.every(({ source }) => source === 'internal_supplier')).toBe(true);
  });
});
