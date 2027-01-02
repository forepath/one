import { createTestOutput, toDownloadJob } from '../../testing/output.testing';

import { InvoicePrintsService } from './invoice-prints.service';

describe('InvoicePrintsService', () => {
  const output = createTestOutput();
  const invoices = { findById: jest.fn() };
  const prints = new InvoicePrintsService(output as never, invoices as never);

  it.each([
    ['invoice', 'Invoice INV-1'],
    ['void', 'Credit note INV-1'],
    ['effort_report', 'Effort report INV-1'],
    ['einvoice', 'E-invoice INV-1'],
  ] as const)('prints a document of an invoice: %s', async (variant, title) => {
    invoices.findById.mockResolvedValue({ invoiceNumber: 'INV-1' });

    await expect(prints.print('i1', variant, 'admin-1')).resolves.toEqual(
      toDownloadJob('print.invoice_document', title, { invoiceId: 'i1', variant }),
    );
  });

  it('refuses an invoice that is not there', async () => {
    output.createJob.mockClear();
    invoices.findById.mockResolvedValue(null);

    await expect(prints.print('i1', 'invoice')).rejects.toThrow('Invoice not found');
    expect(output.createJob).not.toHaveBeenCalled();
  });
});
