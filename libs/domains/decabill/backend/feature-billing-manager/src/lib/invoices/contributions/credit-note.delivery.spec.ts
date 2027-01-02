// archiver ships EcmaScript modules only. No export runs here.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { permanentSpoolError } from '@decabill/output-api';

import { InvoiceStatus } from '../../constants/invoice-status.constants';
import { createDocumentSent, SENT_AT } from '../../testing/output.testing';

import { CreditNoteDelivery } from './credit-note.delivery';

describe('CreditNoteDelivery', () => {
  const invoice = (patch: Record<string, unknown> = {}) => ({
    id: 'inv-1',
    userId: 'user-1',
    invoiceNumber: 'INV-1',
    status: InvoiceStatus.VOID,
    voidDocumentSentAt: SENT_AT,
    ...patch,
  });
  const invoices = {
    findByIdOrThrow: jest.fn(async () => invoice()),
    findById: jest.fn(async () => null),
    claimDelivery: jest.fn(async () => true),
    releaseDelivery: jest.fn(async () => true),
  };
  const documents = {
    assertCreditNoteSendable: jest.fn(),
    getStoredVoidDocumentKey: jest.fn(async () => 'inv-cn.pdf'),
  };
  const emails = { publishVoidDocument: jest.fn(async () => true) };
  const events = { publishInvoiceSent: jest.fn() };
  const auditLog = { log: jest.fn() };
  const delivery = new CreditNoteDelivery(
    invoices as never,
    documents as never,
    { readPdf: async () => Buffer.from('%PDF') } as never,
    emails as never,
    events as never,
    auditLog as never,
  );

  it('has its own number and its own date of sending', async () => {
    await expect(delivery.getSendable('inv-1')).resolves.toEqual({ userId: 'user-1', number: 'INV-1-CN' });
    await delivery.claim('inv-1', SENT_AT, 'letter');
    await delivery.release('inv-1', SENT_AT);

    expect(invoices.claimDelivery).toHaveBeenCalledWith('inv-1', 'voidDocumentSentAt', SENT_AT, 'letter');
    expect(invoices.releaseDelivery).toHaveBeenCalledWith('inv-1', 'voidDocumentSentAt', SENT_AT);
  });

  it('is emailed or posted and written down', async () => {
    const document = await delivery.open('inv-1', SENT_AT);

    await expect(document.sendEmail()).resolves.toBe(true);
    await expect(document.readLetter()).resolves.toEqual({
      documentNumber: 'INV-1-CN',
      documentDate: null,
      pdfs: [Buffer.from('%PDF')],
    });
    await document.recordSent(createDocumentSent('email'));

    expect(emails.publishVoidDocument).toHaveBeenCalledWith(invoice(), 'inv-cn.pdf', 'INV-1-CN');
    expect(events.publishInvoiceSent).toHaveBeenCalledWith(invoice(), 'credit_note', expect.anything());
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({
        process: 'invoice.void_document_send',
        message: 'Sent credit note for invoice INV-1 to the customer',
      }),
    );
    await expect(delivery.getLetterCover('inv-1')).resolves.toEqual({ customerReference: null, language: null });
  });

  it('needs a voided invoice', async () => {
    invoices.findByIdOrThrow.mockResolvedValue(invoice({ status: InvoiceStatus.ISSUED }));

    await expect(delivery.open('inv-1', null)).rejects.toEqual(
      permanentSpoolError('Only voided invoices have a credit note to send'),
    );
  });
});
