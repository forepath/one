import type { EmployeeProfileEntity } from '../entities/employee-profile.entity';

import { EmployeeProfilesService } from './employee-profiles.service';

describe('EmployeeProfilesService', () => {
  const repository = { findByUserId: jest.fn() };
  const service = new EmployeeProfilesService(repository as never);
  const complete = {
    id: 'p1',
    userId: 'u1',
    employeeNumber: 'EMP-000001',
    firstName: 'Ada',
    lastName: 'Admin',
    email: 'ada@example.com',
    addressLine1: 'Main St 1',
    postalCode: '10115',
    city: 'Berlin',
    country: 'DE',
    customData: { secret: 'x' },
    createdAt: new Date(),
    updatedAt: new Date(),
  } as unknown as EmployeeProfileEntity;

  beforeEach(() => jest.clearAllMocks());

  it('reads the record of an account, also in a transaction', async () => {
    const manager = {} as never;

    repository.findByUserId.mockResolvedValue(complete);

    await expect(service.findByUserId('u1', manager)).resolves.toBe(complete);
    expect(repository.findByUserId).toHaveBeenCalledWith('u1', manager);
  });

  it('findOwn returns the own profile without custom data, or null', async () => {
    repository.findByUserId.mockResolvedValueOnce(complete);

    const own = await service.findOwn('u1');

    expect(repository.findByUserId).toHaveBeenCalledWith('u1');
    expect(own).toEqual(expect.objectContaining({ employeeNumber: 'EMP-000001', isComplete: true }));
    expect(own).not.toHaveProperty('customData');

    repository.findByUserId.mockResolvedValueOnce(null);
    await expect(service.findOwn('u2')).resolves.toBeNull();
  });
});
