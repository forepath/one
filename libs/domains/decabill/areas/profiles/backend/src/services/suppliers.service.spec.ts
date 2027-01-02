import { SuppliersService } from './suppliers.service';

describe('SuppliersService', () => {
  const profiles = { findInAnyTenant: jest.fn(), getById: jest.fn(), countAll: jest.fn() };
  const service = new SuppliersService(profiles as never);
  const manager = {} as never;

  it('reads in the transaction of the caller', async () => {
    profiles.findInAnyTenant.mockResolvedValue(null);
    profiles.getById.mockResolvedValue({ id: 's1' });
    profiles.countAll.mockResolvedValue(2);

    await expect(service.findInAnyTenant('s1', manager)).resolves.toBeNull();
    await expect(service.getById('s1', manager)).resolves.toEqual({ id: 's1' });
    await expect(service.countAll()).resolves.toBe(2);
    expect(profiles.findInAnyTenant).toHaveBeenCalledWith('s1', manager);
    expect(profiles.getById).toHaveBeenCalledWith('s1', manager);
  });
});
