// archiver ships EcmaScript modules only. No export runs here.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { permanentSpoolError } from '@decabill/output-api';

import { InvoiceStatus } from '../../constants/invoice-status.constants';
import { createDocumentSent, SENT_AT } from '../../testing/output.testing';

import { InvoiceDelivery } from './invoice.delivery';

describe('InvoiceDelivery', () => {
  const invoice = (patch: Record<string, unknown> = {}) => ({
    id: 'inv-1',
    userId: 'user-1',
    invoiceNumber: 'INV-1',
    status: InvoiceStatus.ISSUED,
    sentAt: SENT_AT,
    issuedAt: new Date('2026-11-24T00:00:00Z'),
    customerOrderReference: 'PO-7',
    language: 'de',
    ...patch,
  });
  const invoices = {
    findByIdOrThrow: jest.fn(),
    findById: jest.fn(async () => invoice()),
    claimDelivery: jest.fn(async () => true),
    releaseDelivery: jest.fn(async () => true),
  };
  const documents = { assertInvoiceSendable: jest.fn(), getStoredPdfKey: jest.fn(async () => 'inv.pdf') };
  const emails = { publishInvoiceIssued: jest.fn(async () => true) };
  const events = { publishInvoiceSent: jest.fn() };
  const auditLog = { log: jest.fn() };
  const delivery = new InvoiceDelivery(
    invoices as never,
    documents as never,
    { readPdf: async () => Buffer.from('%PDF') } as never,
    { getPdfBufferForInvoice: async () => Buffer.from('%PDF-TR') } as never,
    emails as never,
    events as never,
    auditLog as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    invoices.findByIdOrThrow.mockResolvedValue(invoice());
  });

  it('is for invoices that may be sent', async () => {
    await expect(delivery.getSendable('inv-1')).resolves.toEqual({ userId: 'user-1', number: 'INV-1' });
    expect(documents.assertInvoiceSendable).toHaveBeenCalledWith(invoice());
  });

  it('marks the invoice as sent and opens it again', async () => {
    await expect(delivery.claim('inv-1', SENT_AT, 'email')).resolves.toBe(true);
    await expect(delivery.release('inv-1', SENT_AT)).resolves.toBe(true);

    expect(invoices.claimDelivery).toHaveBeenCalledWith('inv-1', 'sentAt', SENT_AT, 'email');
    expect(invoices.releaseDelivery).toHaveBeenCalledWith('inv-1', 'sentAt', SENT_AT);
  });

  it('emails the stored PDF, writes it down and tells others', async () => {
    const document = await delivery.open('inv-1', SENT_AT);

    await expect(document.sendEmail()).resolves.toBe(true);
    await document.recordSent(createDocumentSent('email'));

    expect(emails.publishInvoiceIssued).toHaveBeenCalledWith(invoice(), 'inv.pdf');
    expect(events.publishInvoiceSent).toHaveBeenCalledWith(invoice(), 'invoice', {
      channel: 'email',
      sentAt: SENT_AT.toISOString(),
      spoolJobId: 'job-1',
      supplementary: false,
    });
    expect(auditLog.log).toHaveBeenCalledWith({
      process: 'invoice.send',
      level: 'info',
      message: 'Sent invoice INV-1 to the customer',
      invoiceId: 'inv-1',
      userId: 'user-1',
      context: { adminUserId: 'admin-1', invoiceNumber: 'INV-1' },
    });

    await document.recordSent(createDocumentSent('letter'));
    expect(auditLog.log).toHaveBeenLastCalledWith(expect.objectContaining({ process: 'invoice.send_letter' }));
  });

  it('posts the effort report with the invoice', async () => {
    const document = await delivery.open('inv-1', null);

    await expect(document.readLetter()).resolves.toEqual({
      documentNumber: 'INV-1',
      documentDate: invoice().issuedAt,
      pdfs: [Buffer.from('%PDF')],
    });

    invoices.findByIdOrThrow.mockResolvedValue(invoice({ effortReportStorageKey: 'tr.pdf' }));
    await expect(document.readLetter()).resolves.toMatchObject({
      pdfs: [Buffer.from('%PDF'), Buffer.from('%PDF-TR')],
    });
    await expect(delivery.getLetterCover('inv-1')).resolves.toEqual({ customerReference: 'PO-7', language: 'de' });
  });

  it('ends the job when the invoice was voided or sent otherwise', async () => {
    invoices.findByIdOrThrow.mockResolvedValue(invoice({ status: InvoiceStatus.VOID }));
    await expect(delivery.open('inv-1', null)).rejects.toEqual(
      permanentSpoolError('The invoice was voided and is no longer sent'),
    );

    invoices.findByIdOrThrow.mockResolvedValue(invoice({ sentAt: new Date(0) }));
    await expect(delivery.open('inv-1', SENT_AT)).rejects.toThrow(/no longer waiting/);
  });
});
