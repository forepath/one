// archiver ships EcmaScript modules only. No export runs here.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { createSpooledJob, SPOOL_ID } from '../../testing/output.testing';

import { SupplierInvoiceDocumentSpool } from './supplier-invoice-document.spool';

describe('SupplierInvoiceDocumentSpool', () => {
  it('hands out what the supplier has sent', async () => {
    const buffer = Buffer.from('file');
    const invoices = { downloadDocument: jest.fn(async () => ({ buffer, fileName: 'supplier.pdf' })) };
    const spool = new SupplierInvoiceDocumentSpool(invoices as never);

    await expect(spool.run(createSpooledJob({ supplierInvoiceId: SPOOL_ID }))).resolves.toEqual({
      output: { content: buffer, fileName: 'supplier.pdf', contentType: 'application/pdf' },
    });
    expect(invoices.downloadDocument).toHaveBeenCalledWith(SPOOL_ID);
  });
});
