import { ProfilesEmailsService } from './profiles-emails.service';

describe('ProfilesEmailsService', () => {
  const emails = { send: jest.fn(), sendToParty: jest.fn(), findCheckoutEmail: jest.fn() };
  const service = new ProfilesEmailsService(emails as never);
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

  const recipientOf = async (previous: string | null, profileEmail?: string, accountEmail?: string) => {
    await service.publishNotificationRoutingChanged('u1', ['invoicing'], previous);

    return emails.send.mock.calls.at(-1)[0].recipient({ profileEmail, accountEmail });
  };

  it('writes to the earlier address and to the account', async () => {
    await expect(recipientOf(' old@example.com ', 'new@example.com', 'me@example.com')).resolves.toEqual({
      to: 'old@example.com',
      cc: ['me@example.com'],
    });
  });

  it('writes only once to the same address, and not without one', async () => {
    await expect(recipientOf(null, 'Me@example.com', 'me@example.com')).resolves.toEqual({ to: 'Me@example.com' });
    await expect(recipientOf(null)).resolves.toBeNull();
  });

  it('names the groups and never the new addresses', async () => {
    await service.publishNotificationRoutingChanged('u1', ['invoicing'], null, 'PO-1');
    const context = emails.send.mock.calls[0][0].context(format);

    expect(context).toEqual({ groups: [expect.stringMatching(/\S/)], referenceValue: 'PO-1' });
  });
});
