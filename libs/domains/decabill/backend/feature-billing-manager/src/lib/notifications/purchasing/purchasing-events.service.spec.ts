import { PurchasingEventsService } from './purchasing-events.service';

describe('PurchasingEventsService', () => {
  const events = { publish: jest.fn() };
  const service = new PurchasingEventsService(events as never);

  beforeEach(() => events.publish.mockClear());

  it('has no customer', () => {
    service.publishSupplierProfileCreated({ profileId: 'supplier-1', supplierNumber: 'S-1' });

    expect(events.publish.mock.calls).toEqual([
      ['supplier_profile.created', { profileId: 'supplier-1', supplierNumber: 'S-1' }],
    ]);
  });

  it('only changed drafts have our order number', () => {
    const invoice = { invoiceId: 'inv-1', supplierId: 'supplier-1', ourOrderReference: 'PO-1' };

    service.publishSupplierInvoiceDraft('supplier_invoice.updated', invoice);
    service.publishSupplierInvoiceDraft('supplier_invoice.deleted', invoice);

    expect(events.publish.mock.calls[0][1]).toHaveProperty('ourOrderReference', 'PO-1');
    expect(events.publish.mock.calls[1][1]).toEqual({ invoiceId: 'inv-1', supplierId: 'supplier-1' });
  });
});
