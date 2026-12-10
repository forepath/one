import { UserRole } from '@forepath/identity/backend';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';

import type { EmployeeProfileEntity } from '../entities/employee-profile.entity';

import {
  EMPLOYEE_PROFILE_ROLE_REQUIRED_MESSAGE,
  EmployeeProfilesAdminService,
} from './employee-profiles-admin.service';
import { EmployeeProfilesService } from './employee-profiles.service';

jest.mock('../utils/tenant-query.utils', () => ({ getRequiredTenantId: () => 't1' }));

function profile(overrides: Partial<EmployeeProfileEntity> = {}): EmployeeProfileEntity {
  return {
    id: 'p1',
    tenantId: 't1',
    userId: 'u-admin',
    employeeNumber: 'EMP-000001',
    numberScope: '__shared__',
    firstName: 'Ada',
    lastName: 'Admin',
    addressLine1: 'Main St 1',
    postalCode: '10115',
    city: 'Berlin',
    country: 'DE',
    email: 'ada@example.com',
    phone: null,
    customData: {},
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-02T00:00:00Z'),
    ...overrides,
  } as EmployeeProfileEntity;
}

describe('EmployeeProfilesAdminService', () => {
  const repository = {
    findAll: jest.fn(),
    findByIdOrThrow: jest.fn(),
    findByUserId: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };
  const sequences = { nextEmployeeNumber: jest.fn() };
  const usersRepository = { findByIdForTenant: jest.fn() };
  const publisher = { publish: jest.fn(), publishEmployeeProfile: jest.fn() };
  const search = { scheduleUpsert: jest.fn(), scheduleDelete: jest.fn() };
  const service = new EmployeeProfilesAdminService(
    repository as never,
    sequences as never,
    new EmployeeProfilesService(repository as never),
    usersRepository as never,
    publisher as never,
    search as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    usersRepository.findByIdForTenant.mockImplementation(async (id: string) =>
      id === 'u-admin'
        ? { id, email: 'admin@example.com', role: UserRole.ADMIN }
        : id === 'u-manager'
          ? { id, email: 'manager@example.com', role: UserRole.MANAGER }
          : id === 'u-user'
            ? { id, email: 'user@example.com', role: UserRole.USER }
            : null,
    );
    sequences.nextEmployeeNumber.mockResolvedValue({ number: 'EMP-000002', numberScope: '__shared__' });
    repository.findByUserId.mockResolvedValue(null);
    repository.create.mockImplementation(async (data: Partial<EmployeeProfileEntity>) =>
      profile({ id: 'p2', ...data }),
    );
  });

  describe('create', () => {
    it('allocates an EMP number for a manager and publishes a thin created event', async () => {
      const result = await service.create({ userId: 'u-manager', firstName: '  Max ', country: 'de', email: '' });

      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'u-manager',
          employeeNumber: 'EMP-000002',
          numberScope: '__shared__',
          firstName: 'Max',
          country: 'DE',
          email: null,
          customData: {},
        }),
      );
      expect(result).toEqual(
        expect.objectContaining({ employeeNumber: 'EMP-000002', userRole: UserRole.MANAGER, isFormer: false }),
      );
      expect(publisher.publishEmployeeProfile).toHaveBeenCalledWith('employee_profile.created', expect.any(Object));
      expect(search.scheduleUpsert).toHaveBeenCalledWith(
        'employee-profiles',
        expect.objectContaining({ employeeNumber: 'EMP-000002', tenantId: 't1' }),
      );
    });

    it('rejects regular users without allocating a number', async () => {
      await expect(service.create({ userId: 'u-user' })).rejects.toThrow(
        new BadRequestException(EMPLOYEE_PROFILE_ROLE_REQUIRED_MESSAGE),
      );
      expect(sequences.nextEmployeeNumber).not.toHaveBeenCalled();
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('rejects unknown / other-tenant users and duplicates', async () => {
      await expect(service.create({ userId: 'u-other' })).rejects.toThrow(NotFoundException);

      repository.findByUserId.mockResolvedValueOnce(profile());
      await expect(service.create({ userId: 'u-admin' })).rejects.toThrow(ConflictException);
      expect(sequences.nextEmployeeNumber).not.toHaveBeenCalled();
    });

    it('maps a unique violation of a parallel create to 409', async () => {
      repository.create.mockRejectedValueOnce(Object.assign(new Error('dup'), { code: '23505' }));

      await expect(service.create({ userId: 'u-admin' })).rejects.toThrow(ConflictException);
    });

    it('never takes the number, user or tenant from the request body', async () => {
      await service.create({
        userId: 'u-admin',
        employeeNumber: 'EMP-999999',
        tenantId: 'evil',
        numberScope: 'x',
      } as never);

      const data = repository.create.mock.calls[0][0];

      expect(data.employeeNumber).toBe('EMP-000002');
      expect(data.numberScope).toBe('__shared__');
      expect(data).not.toHaveProperty('tenantId');
    });
  });

  describe('update', () => {
    it('applies editable fields only and reports the changed ones', async () => {
      repository.findByIdOrThrow.mockResolvedValue(profile());
      repository.update.mockImplementation(async (_id: string, patch: Partial<EmployeeProfileEntity>) =>
        profile(patch),
      );

      await service.update('p1', { city: 'Hamburg', firstName: 'Ada', userId: 'u-user', employeeNumber: 'X' } as never);

      expect(repository.update).toHaveBeenCalledWith('p1', { city: 'Hamburg', firstName: 'Ada' });
      expect(publisher.publishEmployeeProfile).toHaveBeenCalledWith('employee_profile.updated', expect.any(Object), [
        'city',
      ]);
    });

    it('publishes nothing when nothing changed', async () => {
      repository.findByIdOrThrow.mockResolvedValue(profile());
      repository.update.mockResolvedValue(profile());

      await service.update('p1', { city: 'Berlin' });

      expect(publisher.publishEmployeeProfile).not.toHaveBeenCalled();
    });
  });

  describe('list', () => {
    it('flags former employees: demoted or deleted accounts', async () => {
      repository.findAll.mockResolvedValue({
        items: [
          profile({ id: 'a', userId: 'u-admin' }),
          profile({ id: 'b', userId: 'u-user' }),
          profile({ id: 'c', userId: 'u-gone' }),
        ],
        total: 3,
      });

      const result = await service.list(10, 0);

      expect(result.items.map((item) => [item.id, item.isFormer, item.userRole ?? null])).toEqual([
        ['a', false, UserRole.ADMIN],
        ['b', true, UserRole.USER],
        ['c', true, null],
      ]);
      expect(result.items[0]).not.toHaveProperty('customData');
    });
  });

  describe('delete', () => {
    it('removes the profile, its search document and publishes deleted', async () => {
      repository.findByIdOrThrow.mockResolvedValue(profile());

      await service.delete('p1');

      expect(repository.delete).toHaveBeenCalledWith('p1');
      expect(search.scheduleDelete).toHaveBeenCalledWith('employee-profiles', 'p1');
      expect(publisher.publishEmployeeProfile).toHaveBeenCalledWith('employee_profile.deleted', expect.any(Object));
    });
  });

  describe('custom data', () => {
    beforeEach(() => {
      repository.update.mockImplementation(async (_id: string, patch: Partial<EmployeeProfileEntity>) =>
        profile(patch),
      );
    });

    it('adds a key and publishes the key only (never the value)', async () => {
      repository.findByIdOrThrow.mockResolvedValue(profile());

      const result = await service.addCustomData('p1', 'payroll.id', 'secret-123');

      expect(result.customData).toEqual({ 'payroll.id': 'secret-123' });
      expect(publisher.publish).toHaveBeenCalledWith('employee_profile.custom_data_added', {
        profileId: 'p1',
        userId: 'u-admin',
        key: 'payroll.id',
      });
    });

    it('rejects prototype keys, invalid keys, duplicates and unknown keys', async () => {
      repository.findByIdOrThrow.mockResolvedValue(profile({ customData: { a: '1' } }));

      await expect(service.addCustomData('p1', '__proto__', 'x')).rejects.toThrow(BadRequestException);
      await expect(service.addCustomData('p1', 'bad key', 'x')).rejects.toThrow(BadRequestException);
      await expect(service.addCustomData('p1', 'a', 'x')).rejects.toThrow(ConflictException);
      await expect(service.updateCustomData('p1', 'missing', 'x')).rejects.toThrow(NotFoundException);
      await expect(service.deleteCustomData('p1', 'missing')).rejects.toThrow(NotFoundException);
    });

    it('updates and deletes existing keys', async () => {
      repository.findByIdOrThrow.mockResolvedValue(profile({ customData: { a: '1', b: '2' } }));

      expect((await service.updateCustomData('p1', 'a', '9')).customData).toEqual({ a: '9', b: '2' });
      expect((await service.deleteCustomData('p1', 'b')).customData).toEqual({ a: '1' });
    });
  });
});
