import { SubscriptionsEmailsService } from './subscriptions-emails.service';

describe('SubscriptionsEmailsService', () => {
  const emails = { send: jest.fn(), sendToParty: jest.fn(), findCheckoutEmail: jest.fn() };
  const service = new SubscriptionsEmailsService(emails as never);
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

  const subscription = { id: 's1', userId: 'u1', number: 'SUB-1' };

  it('reminds of the next period', async () => {
    await service.publishRenewalReminder(subscription as never, 'Plan', '2027-02-01', { billInAdvance: true });
    const [email] = emails.send.mock.calls[0];

    expect(email).toMatchObject({ eventType: 'subscription.renewal_reminder', userId: 'u1' });
    expect(email.context(format)).toMatchObject({
      planName: 'Plan',
      renewalDate: '2027-02-01',
      subscriptionId: 's1',
      billInAdvance: true,
    });
  });

  it('leaves out a missing date', async () => {
    await service.publishRenewalReminder(subscription as never, 'Plan', null);

    expect(emails.send.mock.calls[0][0].context(format)).not.toHaveProperty('renewalDate');
  });
});
