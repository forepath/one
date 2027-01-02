// archiver ships EcmaScript modules only. No export runs here.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { permanentSpoolError } from '@decabill/output-api';
import { BadRequestException, NotFoundException } from '@nestjs/common';

import { InvoiceStatus } from '../../constants/invoice-status.constants';
import { createDocumentSent, SENT_AT } from '../../testing/output.testing';

import { DunningNoticeDelivery } from './dunning-notice.delivery';

describe('DunningNoticeDelivery', () => {
  const notice = (patch: Record<string, unknown> = {}) => ({
    id: 'notice-1',
    caseId: 'case-1',
    invoiceId: 'inv-1',
    userId: 'user-1',
    number: 'DUN-1',
    levelName: 'Reminder',
    noticeDate: '2026-11-24',
    sentAt: SENT_AT,
    pdfStorageKey: 'notice.pdf',
    language: 'de',
    ...patch,
  });
  const invoice = { id: 'inv-1', status: InvoiceStatus.ISSUED, balanceDue: '10.00', customerOrderReference: 'PO-7' };
  const notices = {
    findById: jest.fn(),
    claimDelivery: jest.fn(async () => true),
    releaseDelivery: jest.fn(async () => true),
  };
  const cases = { findById: jest.fn(async (): Promise<object | null> => ({ id: 'case-1' })) };
  const invoices = { findByIdOrThrow: jest.fn(), findById: jest.fn(async () => invoice) };
  const documents = {
    ensureNoticePdf: jest.fn(async () => 'created.pdf'),
    readNoticePdf: jest.fn(async () => Buffer.from('%PDF')),
  };
  const emails = { publishDunningNotice: jest.fn(async () => true) };
  const events = { publishDunningNoticeSent: jest.fn() };
  const auditLog = { log: jest.fn() };
  const delivery = new DunningNoticeDelivery(
    notices as never,
    cases as never,
    invoices as never,
    documents as never,
    emails as never,
    events as never,
    auditLog as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    notices.findById.mockResolvedValue(notice());
    invoices.findByIdOrThrow.mockResolvedValue(invoice);
  });

  it('is for notices that were not sent, while the invoice is open', async () => {
    notices.findById.mockResolvedValue(notice({ sentAt: null }));
    await expect(delivery.getSendable('notice-1')).resolves.toEqual({ userId: 'user-1', number: 'DUN-1' });

    invoices.findByIdOrThrow.mockResolvedValue({ ...invoice, balanceDue: '0.00' });
    await expect(delivery.getSendable('notice-1')).rejects.toThrow(/has been settled/);

    notices.findById.mockResolvedValue(notice());
    await expect(delivery.getSendable('notice-1')).rejects.toThrow('Dunning notice has already been sent');

    notices.findById.mockResolvedValue(null);
    await expect(delivery.getSendable('notice-1')).rejects.toBeInstanceOf(NotFoundException);
    await expect(delivery.getSendable('notice-1', true)).rejects.toEqual(
      new BadRequestException('The dunning notice no longer exists'),
    );
  });

  it('marks the notice as sent and opens it again', async () => {
    await delivery.claim('notice-1', SENT_AT, 'letter');
    await delivery.release('notice-1', SENT_AT);

    expect(notices.claimDelivery).toHaveBeenCalledWith('notice-1', SENT_AT, 'letter');
    expect(notices.releaseDelivery).toHaveBeenCalledWith('notice-1', SENT_AT);
  });

  it('is emailed or posted and written down', async () => {
    const document = await delivery.open('notice-1', SENT_AT);

    await expect(document.sendEmail()).resolves.toBe(true);
    await expect(document.readLetter()).resolves.toEqual({
      documentNumber: 'DUN-1',
      documentDate: new Date('2026-11-24T00:00:00Z'),
      pdfs: [Buffer.from('%PDF')],
    });
    await document.recordSent(createDocumentSent('email'));

    expect(emails.publishDunningNotice).toHaveBeenCalledWith(notice(), invoice, 'notice.pdf');
    expect(events.publishDunningNoticeSent).toHaveBeenCalledWith(
      notice(),
      expect.objectContaining({ channel: 'email' }),
    );
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({
        process: 'invoice.dunning_notice_send',
        message: 'Sent Reminder DUN-1 to the customer',
        invoiceId: 'inv-1',
      }),
    );
    expect(documents.ensureNoticePdf).not.toHaveBeenCalled();
    await expect(delivery.getLetterCover('notice-1')).resolves.toEqual({ customerReference: 'PO-7', language: 'de' });
  });

  it('creates a missing PDF first', async () => {
    notices.findById.mockResolvedValue(notice({ pdfStorageKey: null }));

    const document = await delivery.open('notice-1', SENT_AT);

    await document.sendEmail();
    expect(emails.publishDunningNotice).toHaveBeenCalledWith(expect.anything(), invoice, 'created.pdf');

    cases.findById.mockResolvedValueOnce(null);
    await expect(document.sendEmail()).rejects.toEqual(
      permanentSpoolError('The dunning case of the notice no longer exists'),
    );
  });

  it('ends the job when the invoice was paid or the notice is gone', async () => {
    invoices.findByIdOrThrow.mockResolvedValue({ ...invoice, status: InvoiceStatus.PAID });
    await expect(delivery.open('notice-1', SENT_AT)).rejects.toEqual(
      permanentSpoolError('The invoice has been settled; the notice is no longer sent'),
    );

    notices.findById.mockResolvedValue(null);
    await expect(delivery.open('notice-1', SENT_AT)).rejects.toThrow('The dunning notice no longer exists');
  });
});
