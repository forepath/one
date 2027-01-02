import { CloudAccountsEmailsService } from './cloud-accounts-emails.service';

describe('CloudAccountsEmailsService', () => {
  const emails = { send: jest.fn().mockResolvedValue(true) };
  const service = new CloudAccountsEmailsService(emails as never);
  const sent = () => emails.send.mock.calls[emails.send.mock.calls.length - 1][0];

  beforeEach(() => emails.send.mockClear());

  it.each(['locked', 'unlocked'] as const)('tells the customer that the account is %s', async (change) => {
    const account = { accountName: 'Main', providerName: 'Hetzner' };

    await service.publishCustomerAccountLock(`customer_cloud_account.${change}`, 'user-1', account);

    expect(sent()).toEqual(
      expect.objectContaining({
        eventType: `customer_cloud_account.${change}`,
        userId: 'user-1',
        routing: 'service',
        templateKey: `customer-cloud-account-${change}`,
      }),
    );
    expect(sent().context()).toEqual(account);
  });
});
