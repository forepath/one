import { AdminCustomerDnsAccountsController } from './admin-customer-dns-accounts.controller';

describe('AdminCustomerDnsAccountsController', () => {
  const accounts = {
    assertCustomerInTenant: jest.fn(),
    ownerOf: jest.fn().mockResolvedValue('user-1'),
    list: jest.fn(),
    get: jest.fn(),
    listDomains: jest.fn(),
    setActiveAsAdmin: jest.fn(),
    verify: jest.fn(),
  };
  const controller = new AdminCustomerDnsAccountsController(accounts as never);
  const req = { user: { id: 'admin-1', roles: ['admin'] } } as never;

  beforeEach(() => jest.clearAllMocks());

  it('lists accounts of customers of the tenant only', async () => {
    await controller.list('user-1', 'term', 5, 10);

    expect(accounts.assertCustomerInTenant).toHaveBeenCalledWith('user-1');
    expect(accounts.list).toHaveBeenCalledWith('user-1', { search: 'term', limit: 5, offset: 10 });

    accounts.assertCustomerInTenant.mockRejectedValueOnce(new Error('other tenant'));
    accounts.list.mockClear();

    await expect(controller.list('user-2')).rejects.toThrow('other tenant');
    expect(accounts.list).not.toHaveBeenCalled();
  });

  it('reads an account through its owner', async () => {
    await controller.get('acc-1');
    await controller.domains('acc-1');

    expect(accounts.get).toHaveBeenCalledWith('user-1', 'acc-1');
    expect(accounts.listDomains).toHaveBeenCalledWith('user-1', 'acc-1');
  });

  it('changes and checks an account as an employee', async () => {
    await controller.update(req, 'acc-1', { isActive: false });
    await controller.verify(req, 'acc-1');

    expect(accounts.setActiveAsAdmin).toHaveBeenCalledWith('acc-1', false, 'admin-1');
    expect(accounts.verify).toHaveBeenCalledWith('user-1', 'acc-1', { userId: 'admin-1', isAdmin: true });
  });
});
