import { CustomerCloudAccountNoticesService } from './customer-cloud-account-notices.service';

describe('CustomerCloudAccountNoticesService', () => {
  const findOne = jest.fn();
  const findSubscription = jest.fn();
  const email = {
    publishCustomerCloudAccountInvalid: jest.fn(),
    publishCustomerAccountLock: jest.fn(),
    publishCustomerCloudServerLeft: jest.fn(),
  };
  const service = new CustomerCloudAccountNoticesService(
    { getRepository: () => ({ findOne }) } as never,
    { find: (id: string) => (id === 'acme' ? { displayName: 'Acme' } : null) } as never,
    { findSubscription } as never,
    email as never,
  );
  const account = { userId: 'user-1', name: 'Project A', providerId: 'acme' };

  beforeEach(() => jest.clearAllMocks());

  it('tells the customer about refused credentials and about locks', async () => {
    await service.credentialsRejected(account);
    await service.lockChanged({ ...account, providerId: 'gone' }, 'locked');

    expect(email.publishCustomerCloudAccountInvalid).toHaveBeenCalledWith('user-1', {
      accountName: 'Project A',
      providerName: 'Acme',
    });
    expect(email.publishCustomerAccountLock).toHaveBeenCalledWith('customer_cloud_account.locked', 'user-1', {
      accountName: 'Project A',
      providerName: 'gone',
    });
  });

  it('names the server that stays in the account', async () => {
    const subscription = { userId: 'user-1', number: 'SUB-1', planName: 'Small' };

    findSubscription.mockResolvedValue(subscription);
    findOne.mockResolvedValue(account);

    await service.serverLeftInCustomerCloud(
      { id: 's-1' },
      { customerCloudAccountId: 'acc-1', providerReference: '42' },
    );

    expect(email.publishCustomerCloudServerLeft).toHaveBeenCalledWith(subscription, 'Small', {
      accountName: 'Project A',
      serverId: '42',
    });
  });

  it('sends nothing without a subscription and never fails', async () => {
    findSubscription.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('database'));
    email.publishCustomerCloudAccountInvalid.mockRejectedValueOnce(new Error('mail'));

    await service.serverLeftInCustomerCloud({ id: 's-1' }, {});
    await service.serverLeftInCustomerCloud({ id: 's-1' }, {});
    await service.credentialsRejected(account);

    expect(email.publishCustomerCloudServerLeft).not.toHaveBeenCalled();
  });
});
