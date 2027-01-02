import { CustomerCloudAccountsController } from './customer-cloud-accounts.controller';

describe('CustomerCloudAccountsController', () => {
  const accounts = {
    list: jest.fn(),
    get: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    verify: jest.fn(),
    delete: jest.fn(),
    choicesFor: jest.fn(),
    listServices: jest.fn(),
  };
  const controller = new CustomerCloudAccountsController(accounts as never);
  const req = { user: { id: 'user-1', roles: ['user'] } } as never;
  const actor = { userId: 'user-1', isAdmin: false };

  beforeEach(() => jest.clearAllMocks());

  it('reads only accounts of the caller', async () => {
    await controller.list(req, 'term', 'cloud', 5, 10);
    await controller.choices(req, 'type-1', ' hetzner ');
    await controller.choices(req, 'type-1', ' ');
    await controller.services(req, 'acc-1');

    expect(accounts.list).toHaveBeenCalledWith('user-1', { search: 'term', kind: 'cloud', limit: 5, offset: 10 });
    expect(accounts.choicesFor.mock.calls).toEqual([
      ['user-1', 'type-1', ['hetzner']],
      ['user-1', 'type-1', undefined],
    ]);
    expect(accounts.listServices).toHaveBeenCalledWith('user-1', 'acc-1');

    await controller.get(req, 'acc-1');

    expect(accounts.get).toHaveBeenCalledWith('user-1', 'acc-1');
  });

  it('writes as the caller, never as an employee', async () => {
    const dto = { name: 'Project A' } as never;

    await controller.create(req, dto);
    await controller.update(req, 'acc-1', dto);
    await controller.verify(req, 'acc-1');
    await controller.delete(req, 'acc-1');

    expect(accounts.create).toHaveBeenCalledWith('user-1', dto, actor);
    expect(accounts.update).toHaveBeenCalledWith('user-1', 'acc-1', dto, actor);
    expect(accounts.verify).toHaveBeenCalledWith('user-1', 'acc-1', actor);
    expect(accounts.delete).toHaveBeenCalledWith('user-1', 'acc-1', actor);
  });

  it('refuses a request without a person', async () => {
    await expect(controller.get({} as never, 'acc-1')).rejects.toThrow();
    expect(accounts.get).not.toHaveBeenCalled();
  });
});
