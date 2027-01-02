import { DnsEmailsService } from './dns-emails.service';

describe('DnsEmailsService', () => {
  const emails = { send: jest.fn().mockResolvedValue(true) };
  const service = new DnsEmailsService(emails as never);
  const sent = () => emails.send.mock.calls[emails.send.mock.calls.length - 1][0];

  beforeEach(() => emails.send.mockClear());

  it.each(['locked', 'unlocked'] as const)('tells the customer that the account is %s', async (change) => {
    const account = { accountName: 'Main', providerName: 'Hetzner' };

    await service.publishCustomerAccountLock(`customer_dns_account.${change}`, 'user-1', account);

    expect(sent()).toEqual(
      expect.objectContaining({
        eventType: `customer_dns_account.${change}`,
        userId: 'user-1',
        routing: 'service',
        templateKey: `customer-dns-account-${change}`,
      }),
    );
    expect(sent().context()).toEqual(account);
  });
});
