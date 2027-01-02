import { OffersEmailsService } from '@forepath/decabill/backend';

import { createEmails } from './customer-emails.testing';

describe('OffersEmailsService', () => {
  const emailDispatcher = { publish: jest.fn() };
  const customerProfilesRepository = { findByUserId: jest.fn() };
  const usersRepository = { findByIdForTenant: jest.fn() };
  const publisher = new OffersEmailsService(
    createEmails(emailDispatcher as never, customerProfilesRepository as never, usersRepository as never),
  );
  const profile = {
    email: 'billing@example.com',
    firstName: 'Ada',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    emailDispatcher.publish.mockResolvedValue(undefined);
    customerProfilesRepository.findByUserId.mockResolvedValue(profile);
    usersRepository.findByIdForTenant.mockResolvedValue(null);
  });

  it('publishes offer revoked and expired emails without attachment', async () => {
    const offer = {
      id: 'offer-1',
      userId: 'user-1',
      offerNumber: 'OFF-2026-00001',
      totalGross: 119,
      currency: 'EUR',
      expiresAt: new Date('2026-12-31T00:00:00Z'),
    };

    await expect(publisher.publishOfferRevoked(offer as never)).resolves.toBe(true);
    await expect(publisher.publishOfferExpired(offer as never)).resolves.toBe(true);

    expect(emailDispatcher.publish).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        eventType: 'offer.revoked',
        templateKey: 'offer-revoked',
        to: 'billing@example.com',
        templateContext: expect.objectContaining({ offerNumber: 'OFF-2026-00001', amountLabel: '119.00 EUR' }),
      }),
    );
    expect(emailDispatcher.publish).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        eventType: 'offer.expired',
        templateKey: 'offer-expired',
        templateContext: expect.objectContaining({ expiresAtLabel: expect.any(String) }),
      }),
    );
    expect(emailDispatcher.publish.mock.calls[0]?.[0]).not.toHaveProperty('attachments');
  });

  it('publishes offer accepted / declined confirmations and reports whether they were queued', async () => {
    const offer = { id: 'offer-1', userId: 'user-1', offerNumber: 'OFF-1', totalGross: 119, currency: 'EUR' };

    await expect(publisher.publishOfferAcceptedConfirmation(offer as never)).resolves.toBe(true);
    await expect(publisher.publishOfferDeclinedConfirmation(offer as never)).resolves.toBe(true);
    expect(emailDispatcher.publish).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ eventType: 'offer.accepted', templateKey: 'offer-accepted-confirmation' }),
    );
    expect(emailDispatcher.publish).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        eventType: 'offer.declined',
        templateKey: 'offer-declined-confirmation',
        to: 'billing@example.com',
        templateContext: expect.objectContaining({ offerNumber: 'OFF-1', amountLabel: '119.00 EUR' }),
      }),
    );
    expect(emailDispatcher.publish.mock.calls[1]?.[0]).not.toHaveProperty('attachments');

    await expect(
      publisher.publishOfferDeclinedConfirmation({ userId: 'user-1', offerNumber: null } as never),
    ).resolves.toBe(false);
    customerProfilesRepository.findByUserId.mockResolvedValue(null);
    await expect(publisher.publishOfferAcceptedConfirmation({ ...offer, userId: 'user-x' } as never)).resolves.toBe(
      false,
    );
    expect(emailDispatcher.publish).toHaveBeenCalledTimes(2);
  });

  it('attaches the order confirmation PDF to the acceptance confirmation when it is stored', async () => {
    const offer = {
      id: 'offer-1',
      userId: 'user-1',
      offerNumber: 'OFF-1',
      confirmationNumber: 'OFF-1-OC',
      totalGross: 119,
      currency: 'EUR',
    };

    await expect(
      publisher.publishOfferAcceptedConfirmation(offer as never, 'user-1/offer-1-confirmation.pdf'),
    ).resolves.toBe(true);
    expect(emailDispatcher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        templateKey: 'offer-accepted-confirmation',
        templateContext: expect.objectContaining({ offerNumber: 'OFF-1', confirmationNumber: 'OFF-1-OC' }),
        attachments: [{ storageKey: 'user-1/offer-1-confirmation.pdf', filename: 'OFF-1-OC.pdf' }],
      }),
    );

    // Without a stored PDF (generation failed) the confirmation email still goes out, without attachment.
    await publisher.publishOfferAcceptedConfirmation(offer as never, null);
    expect(emailDispatcher.publish.mock.calls[1]?.[0]).not.toHaveProperty('attachments');
    expect(emailDispatcher.publish.mock.calls[1]?.[0].templateContext).not.toHaveProperty('confirmationNumber');
  });

  it('skips offer revoked / expired emails without number or recipient', async () => {
    await expect(publisher.publishOfferRevoked({ userId: 'user-1', offerNumber: null } as never)).resolves.toBe(false);

    customerProfilesRepository.findByUserId.mockResolvedValue(null);
    await expect(
      publisher.publishOfferExpired({
        userId: 'user-1',
        offerNumber: 'OFF-1',
        totalGross: 1,
        currency: 'EUR',
      } as never),
    ).resolves.toBe(false);
    expect(emailDispatcher.publish).not.toHaveBeenCalled();
  });
});
