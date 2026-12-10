import type { EmployeeProfileEntity } from '../entities/employee-profile.entity';

import { employeeProfileDisplayName, EmployeeProfilesService } from './employee-profiles.service';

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

  it('isProfileComplete needs name, email and postal address', () => {
    expect(service.isProfileComplete(complete)).toBe(true);
    expect(service.isProfileComplete({ ...complete, city: '  ' } as EmployeeProfileEntity)).toBe(false);
    expect(service.isProfileComplete(null)).toBe(false);
  });

  it('getOwn returns the own profile without custom data, or null', async () => {
    repository.findByUserId.mockResolvedValueOnce(complete);

    const own = await service.getOwn('u1');

    expect(repository.findByUserId).toHaveBeenCalledWith('u1');
    expect(own).toEqual(expect.objectContaining({ employeeNumber: 'EMP-000001', isComplete: true }));
    expect(own).not.toHaveProperty('customData');

    repository.findByUserId.mockResolvedValueOnce(null);
    await expect(service.getOwn('u2')).resolves.toBeNull();
  });

  it('employeeProfileDisplayName joins the names', () => {
    expect(employeeProfileDisplayName(complete)).toBe('Ada Admin');
    expect(employeeProfileDisplayName({ firstName: ' ', lastName: null } as EmployeeProfileEntity)).toBeNull();
    expect(employeeProfileDisplayName(null)).toBeNull();
  });
});
