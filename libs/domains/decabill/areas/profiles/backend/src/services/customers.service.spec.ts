import { CustomersService } from './customers.service';

describe('CustomersService', () => {
  const profiles = {
    findByUserId: jest.fn(),
    listByUserIds: jest.fn(),
    getById: jest.fn(),
    countAll: jest.fn(),
    update: jest.fn(),
  };
  const service = new CustomersService(profiles as never);
  const manager = {} as never;

  it('reads in the transaction of the caller', async () => {
    profiles.findByUserId.mockResolvedValue({ id: 'p1' });
    profiles.listByUserIds.mockResolvedValue([{ id: 'p1' }]);
    profiles.getById.mockResolvedValue({ id: 'p1' });
    profiles.countAll.mockResolvedValue(3);

    await expect(service.findByUserId('u1', manager)).resolves.toEqual({ id: 'p1' });
    await expect(service.listByUserIds(['u1'], manager)).resolves.toEqual([{ id: 'p1' }]);
    await expect(service.getById('p1', manager)).resolves.toEqual({ id: 'p1' });
    await expect(service.countAll()).resolves.toBe(3);
    expect(profiles.findByUserId).toHaveBeenCalledWith('u1', manager);
    expect(profiles.listByUserIds).toHaveBeenCalledWith(['u1'], manager);
    expect(profiles.getById).toHaveBeenCalledWith('p1', manager);
  });

  it('knows whether an order has everything it needs', () => {
    expect(service.isProfileComplete(null)).toBe(false);
  });

  it('gives the version for answers of other areas', () => {
    const version = service.versionOf({ firstName: 'Ada' } as never);

    expect(service.versionOf({ firstName: 'Ada', stripeCustomerId: 'cus_1' } as never)).toBe(version);
    expect(service.versionOf({ firstName: 'Eva' } as never)).not.toBe(version);
  });

  it('stores what the payment provider told', async () => {
    await service.updatePayment('p1', { stripeCustomerId: 'cus_1' });

    expect(profiles.update).toHaveBeenCalledWith('p1', { stripeCustomerId: 'cus_1' });
  });
});
