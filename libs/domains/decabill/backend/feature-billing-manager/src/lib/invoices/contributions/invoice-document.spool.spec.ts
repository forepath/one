// archiver ships EcmaScript modules only. No export runs here.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { permanentSpoolError } from '@decabill/output-api';
import { NotFoundException } from '@nestjs/common';

import { createSpooledJob, SPOOL_ID } from '../../testing/output.testing';

import { InvoiceDocumentSpool } from './invoice-document.spool';

describe('InvoiceDocumentSpool', () => {
  const pdf = Buffer.from('%PDF');
  const invoices = { findById: jest.fn() };
  const documents = {
    getPdfBuffer: jest.fn(async () => pdf),
    getVoidPdfBuffer: jest.fn(async () => pdf),
    getEffortReportPdfBuffer: jest.fn(async () => pdf),
    getStructuredEinvoice: jest.fn(async () => ({ xml: '<x/>', fileName: 'INV-1.xml' })),
  };
  const spool = new InvoiceDocumentSpool(invoices as never, documents as never);
  const print = (variant?: string) => spool.run(createSpooledJob({ invoiceId: SPOOL_ID, variant }));

  beforeEach(() => invoices.findById.mockResolvedValue({ id: SPOOL_ID, invoiceNumber: 'INV-1', subscriptionId: null }));

  it.each([
    [undefined, 'INV-1.pdf'],
    ['void', 'INV-1-void.pdf'],
    ['effort_report', 'effort-report-INV-1.pdf'],
  ])('prints the document that was asked for: %s', async (variant, fileName) => {
    await expect(print(variant)).resolves.toEqual({
      output: { content: pdf, fileName, contentType: 'application/pdf' },
    });
  });

  it('hands out the electronic invoice', async () => {
    await expect(print('einvoice')).resolves.toEqual({
      output: { content: Buffer.from('<x/>'), fileName: 'INV-1.xml', contentType: 'application/xml; charset=utf-8' },
    });
  });

  it('ends the job when there is no such document', async () => {
    await expect(print('other')).rejects.toEqual(permanentSpoolError('Invalid download job input'));

    documents.getVoidPdfBuffer.mockRejectedValueOnce(new NotFoundException('gone'));
    await expect(print('void')).rejects.toEqual(permanentSpoolError('gone'));

    invoices.findById.mockResolvedValue(null);
    await expect(print()).rejects.toEqual(permanentSpoolError('Invoice not found'));
  });
});
