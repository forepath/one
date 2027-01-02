// archiver ships EcmaScript modules only. No export runs here.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { permanentSpoolError } from '@decabill/output-api';

import { createDocumentSent, SENT_AT } from '../../testing/output.testing';

import { OfferDelivery } from './offer.delivery';

describe('OfferDelivery', () => {
  const offer = (patch: Record<string, unknown> = {}) => ({
    id: 'offer-1',
    userId: 'user-1',
    offerNumber: 'OFF-1',
    status: 'archived',
    sentAt: SENT_AT,
    customerOrderReference: 'PO-7',
    language: 'de',
    ...patch,
  });
  const offers = {
    findByIdOrThrow: jest.fn(async () => offer()),
    claimSent: jest.fn(async () => true),
    releaseSent: jest.fn(async () => true),
  };
  const archive = {
    assertOfferSendable: jest.fn(),
    getStoredPdfKey: jest.fn(async () => 'offer.pdf'),
    afterDelivery: jest.fn(),
  };
  const emails = { publishOfferArchived: jest.fn(async () => true) };
  const events = { publishOfferSent: jest.fn() };
  const auditLog = { log: jest.fn() };
  const delivery = new OfferDelivery(
    offers as never,
    archive as never,
    { readPdf: async () => Buffer.from('%PDF-O') } as never,
    emails as never,
    events as never,
    auditLog as never,
  );

  it('is for archived offers and marks them as sent', async () => {
    await expect(delivery.getSendable('offer-1')).resolves.toEqual({ userId: 'user-1', number: 'OFF-1' });
    await delivery.claim('offer-1', SENT_AT, 'email');
    await delivery.release('offer-1', SENT_AT);

    expect(archive.assertOfferSendable).toHaveBeenCalled();
    expect(offers.claimSent).toHaveBeenCalledWith('offer-1', SENT_AT, 'email');
    expect(offers.releaseSent).toHaveBeenCalledWith('offer-1', SENT_AT);
  });

  it('emails or posts the offer and goes on with it afterwards', async () => {
    const document = await delivery.open('offer-1', SENT_AT);

    await expect(document.sendEmail()).resolves.toBe(true);
    await expect(document.readLetter()).resolves.toMatchObject({
      documentNumber: 'OFF-1',
      pdfs: [Buffer.from('%PDF-O')],
    });
    await document.recordSent(createDocumentSent('letter'));

    expect(emails.publishOfferArchived).toHaveBeenCalledWith(offer(), 'offer.pdf');
    expect(events.publishOfferSent).toHaveBeenCalledWith(offer(), expect.objectContaining({ channel: 'letter' }));
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({ process: 'offer.send_letter', offerId: 'offer-1' }),
    );
    expect(archive.afterDelivery).toHaveBeenCalledWith('offer-1');
    await expect(delivery.getLetterCover('offer-1')).resolves.toEqual({ customerReference: 'PO-7', language: 'de' });
  });

  it('ends the job when the offer was revoked', async () => {
    offers.findByIdOrThrow.mockResolvedValue(offer({ status: 'revoked' }));

    await expect(delivery.open('offer-1', null)).rejects.toEqual(
      permanentSpoolError('The offer is revoked and is no longer sent'),
    );
  });
});
