import { OffersEmailsService } from './offers-emails.service';

describe('OffersEmailsService', () => {
  const emails = { send: jest.fn(), sendToParty: jest.fn(), findCheckoutEmail: jest.fn() };
  const service = new OffersEmailsService(emails as never);
  const format = {
    language: 'en',
    amount: (value: number, currency: string) => `${value} ${currency}`,
    date: (value?: string | null) => value ?? undefined,
    dateLabel: (value?: string | null) => value ?? undefined,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    emails.send.mockResolvedValue(true);
    emails.sendToParty.mockResolvedValue(true);
  });

  const offer = { userId: 'u1', offerNumber: 'O-1', totalGross: '5', currency: 'EUR', expiresAt: '2027-02-01' };
  const sent = () => emails.send.mock.calls[0][0];

  it('attaches the order confirmation once it is stored', async () => {
    await service.publishOfferAcceptedConfirmation({ ...offer, confirmationNumber: 'O-1-OC' } as never, 'key');

    expect(sent()).toMatchObject({
      eventType: 'offer.accepted',
      attachments: [{ storageKey: 'key', filename: 'O-1-OC.pdf' }],
    });
    expect(sent().context(format)).toMatchObject({ offerNumber: 'O-1', confirmationNumber: 'O-1-OC' });
  });

  it('confirms without an attachment otherwise', async () => {
    await service.publishOfferAcceptedConfirmation({ ...offer, confirmationNumber: 'O-1-OC' } as never);

    expect(sent()).not.toHaveProperty('attachments');
    expect(sent().context(format)).not.toHaveProperty('confirmationNumber');
  });

  it('names the end of the offer', async () => {
    await expect(service.publishOfferRevoked(offer as never)).resolves.toBe(true);

    expect(sent().context(format)).toEqual({ offerNumber: 'O-1', amountLabel: '5 EUR', expiresAtLabel: '2027-02-01' });
  });

  it('sends nothing for a draft', async () => {
    await expect(service.publishOfferExpired({ ...offer, offerNumber: null } as never)).resolves.toBe(false);
  });
});
