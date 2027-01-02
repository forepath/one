import { createTestOutput, toDownloadJob } from '../../testing/output.testing';

import { SupplierInvoicePrintsService } from './supplier-invoice-prints.service';

describe('SupplierInvoicePrintsService', () => {
  it('hands out the invoice of a supplier', async () => {
    const invoices = { findByIdOrThrow: jest.fn(async () => ({ invoiceNumber: 'SUP-1' })) };
    const prints = new SupplierInvoicePrintsService(createTestOutput() as never, invoices as never);

    await expect(prints.print('s1', 'admin-1')).resolves.toEqual(
      toDownloadJob('print.supplier_invoice_document', 'Supplier invoice SUP-1', { supplierInvoiceId: 's1' }),
    );
  });
});
