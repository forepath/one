// archiver ships EcmaScript modules only. No export runs here.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { permanentSpoolError } from '@decabill/output-api';
import { BadRequestException } from '@nestjs/common';

import { createDocumentSent, SENT_AT } from '../../testing/output.testing';

import { OrderConfirmationDelivery } from './order-confirmation.delivery';

describe('OrderConfirmationDelivery', () => {
  const offer = (patch: Record<string, unknown> = {}) => ({
    id: 'offer-1',
    userId: 'user-1',
    offerNumber: 'OFF-1',
    status: 'accepted',
    acceptedAt: new Date('2026-11-24T00:00:00Z'),
    confirmationSentAt: SENT_AT,
    ...patch,
  });
  const offers = {
    findByIdOrThrow: jest.fn(),
    claimSent: jest.fn(),
    claimConfirmationSent: jest.fn(async () => true),
    releaseConfirmationSent: jest.fn(async () => true),
  };
  const confirmations = {
    assertConfirmationSendable: jest.fn(),
    getStoredPdfKey: jest.fn(async () => 'offer-confirmation.pdf'),
  };
  const emails = { publishOfferAcceptedConfirmation: jest.fn(async () => true) };
  const events = { publishOfferConfirmationSent: jest.fn() };
  const auditLog = { log: jest.fn() };
  const pdfs = { readPdf: jest.fn(async () => Buffer.from('%PDF-O')) };
  const delivery = new OrderConfirmationDelivery(
    offers as never,
    confirmations as never,
    pdfs as never,
    emails as never,
    events as never,
    auditLog as never,
  );

  beforeEach(() => offers.findByIdOrThrow.mockResolvedValue(offer()));

  it('takes its number from the offer but has its own date of sending', async () => {
    await expect(delivery.getSendable('offer-1')).resolves.toEqual({ userId: 'user-1', number: 'OFF-1-OC' });
    await delivery.claim('offer-1', SENT_AT, 'email');
    await delivery.release('offer-1', SENT_AT);

    expect(offers.claimConfirmationSent).toHaveBeenCalledWith('offer-1', SENT_AT, 'email');
    expect(offers.releaseConfirmationSent).toHaveBeenCalledWith('offer-1', SENT_AT);
    expect(offers.claimSent).not.toHaveBeenCalled();
  });

  it('refuses what the offer does not allow', async () => {
    confirmations.assertConfirmationSendable.mockImplementationOnce(() => {
      throw new BadRequestException('Order confirmation has already been sent');
    });

    await expect(delivery.getSendable('offer-1')).rejects.toThrow('Order confirmation has already been sent');
  });

  it('is emailed or posted with the number that its PDF got', async () => {
    const document = await delivery.open('offer-1', SENT_AT);
    const numbered = offer({ confirmationNumber: 'OFF-1-OC' });

    offers.findByIdOrThrow.mockResolvedValue(numbered);

    await expect(document.sendEmail()).resolves.toBe(true);
    await expect(document.readLetter()).resolves.toEqual({
      documentNumber: 'OFF-1-OC',
      documentDate: offer().acceptedAt,
      pdfs: [Buffer.from('%PDF-O')],
    });
    await document.recordSent(createDocumentSent('email'));

    expect(emails.publishOfferAcceptedConfirmation).toHaveBeenCalledWith(numbered, 'offer-confirmation.pdf');
    expect(pdfs.readPdf).toHaveBeenCalledWith('offer-confirmation.pdf');
    expect(events.publishOfferConfirmationSent).toHaveBeenCalledWith(
      offer(),
      expect.objectContaining({ channel: 'email' }),
    );
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({ process: 'offer.confirmation_send', offerId: 'offer-1' }),
    );
  });

  it('ends the job when the offer is not accepted or was sent otherwise', async () => {
    offers.findByIdOrThrow.mockResolvedValue(offer({ status: 'archived' }));
    await expect(delivery.open('offer-1', null)).rejects.toEqual(
      permanentSpoolError('The offer is archived; it has no order confirmation'),
    );

    offers.findByIdOrThrow.mockResolvedValue(offer({ confirmationSentAt: new Date(0) }));
    await expect(delivery.open('offer-1', SENT_AT)).rejects.toThrow(/no longer waiting/);
  });
});
