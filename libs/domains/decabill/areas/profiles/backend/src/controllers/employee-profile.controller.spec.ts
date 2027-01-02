import 'reflect-metadata';

import { USERS_ROLES_KEY, UserRole } from '@forepath/shared/backend/util-access';
import { BadRequestException } from '@nestjs/common';

import { EmployeeProfileController } from './employee-profile.controller';

describe('EmployeeProfileController', () => {
  const employees = { findOwn: jest.fn() };
  const controller = new EmployeeProfileController(employees as never);

  it('is for administrators and managers', () => {
    expect(Reflect.getMetadata(USERS_ROLES_KEY, EmployeeProfileController)).toEqual([UserRole.ADMIN, UserRole.MANAGER]);
  });

  it('gives the own profile', async () => {
    employees.findOwn.mockResolvedValue({ id: 'e1' });

    await expect(controller.get({ user: { id: 'u1', roles: ['admin'] } } as never)).resolves.toEqual({ id: 'e1' });
    expect(employees.findOwn).toHaveBeenCalledWith('u1');
  });

  it('refuses a request without an account', async () => {
    await expect(controller.get()).rejects.toThrow(BadRequestException);
  });
});
