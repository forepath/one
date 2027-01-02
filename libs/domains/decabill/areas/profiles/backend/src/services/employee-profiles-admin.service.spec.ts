import { UserRole } from '@forepath/shared/backend/util-access';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';

import type { EmployeeProfileEntity } from '../entities/employee-profile.entity';

import { EmployeeProfilesAdminService } from './employee-profiles-admin.service';
import { EmployeeRatesService } from './employee-rates.service';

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
    listPage: jest.fn(),
    getById: jest.fn(),
    findByUserId: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };
  const sequences = { nextEmployeeNumber: jest.fn() };
  const usersRepository = { findByIdForTenant: jest.fn() };
  const events = { publishEmployee: jest.fn(), publishCustomData: jest.fn() };
  const search = { scheduleUpsert: jest.fn(), scheduleDelete: jest.fn() };
  const contributions = { assertDeletable: jest.fn() };
  const trustScores = { ensureFreshSnapshot: jest.fn() };
  const rates = {
    functionalCurrency: () => 'EUR',
    validateRate: (price: { currency: string; amount: number }) => price,
    listRates: jest.fn(),
    replaceRates: jest.fn(),
    deleteRate: jest.fn(),
    deleteAllRates: jest.fn(),
    valuePendingHours: jest.fn(),
    revalueHours: jest.fn(),
  };
  const service = new EmployeeProfilesAdminService(
    repository as never,
    sequences as never,
    new EmployeeRatesService(rates),
    trustScores as never,
    contributions as never,
    events as never,
    usersRepository as never,
    search as never,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    trustScores.ensureFreshSnapshot.mockImplementation(async (value: unknown) => value);
    rates.listRates.mockResolvedValue([]);
    rates.deleteRate.mockResolvedValue(undefined);
    rates.valuePendingHours.mockResolvedValue(undefined);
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
      expect(events.publishEmployee).toHaveBeenCalledWith('created', expect.any(Object));
      expect(search.scheduleUpsert).toHaveBeenCalledWith(
        'employee-profiles',
        expect.objectContaining({ employeeNumber: 'EMP-000002', tenantId: 't1' }),
      );
    });

    it('rejects regular users without allocating a number', async () => {
      await expect(service.create({ userId: 'u-user' })).rejects.toThrow(
        new BadRequestException('Employee profiles are only available for admin and manager accounts'),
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
      repository.create.mockRejectedValueOnce(
        new QueryFailedError('', [], Object.assign(new Error('dup'), { code: '23505' })),
      );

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
      repository.getById.mockResolvedValue(profile());
      repository.update.mockImplementation(async (_id: string, patch: Partial<EmployeeProfileEntity>) =>
        profile(patch),
      );

      await service.update('p1', { city: 'Hamburg', firstName: 'Ada', userId: 'u-user', employeeNumber: 'X' } as never);

      expect(repository.update).toHaveBeenCalledWith('p1', { city: 'Hamburg', firstName: 'Ada' });
      expect(events.publishEmployee).toHaveBeenCalledWith('updated', expect.any(Object), ['city']);
    });

    it('publishes nothing when nothing changed', async () => {
      repository.getById.mockResolvedValue(profile());
      repository.update.mockResolvedValue(profile());

      await service.update('p1', { city: 'Berlin' });

      expect(events.publishEmployee).not.toHaveBeenCalled();
    });
  });

  describe('list', () => {
    it('flags former employees: demoted or deleted accounts', async () => {
      repository.listPage.mockResolvedValue({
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
      repository.getById.mockResolvedValue(profile());

      await service.delete('p1');

      expect(repository.delete).toHaveBeenCalledWith('p1');
      expect(search.scheduleDelete).toHaveBeenCalledWith('employee-profiles', 'p1');
      expect(events.publishEmployee).toHaveBeenCalledWith('deleted', expect.any(Object));
    });
  });

  it('keeps a profile that another area still needs', async () => {
    repository.getById.mockResolvedValue(profile());
    contributions.assertDeletable.mockRejectedValue(new BadRequestException('in use'));

    await expect(service.delete('p1')).rejects.toThrow('in use');
    expect(repository.delete).not.toHaveBeenCalled();
  });

  describe('custom data', () => {
    beforeEach(() => {
      repository.update.mockImplementation(async (_id: string, patch: Partial<EmployeeProfileEntity>) =>
        profile(patch),
      );
    });

    it('adds a key and announces its name', async () => {
      repository.getById.mockResolvedValue(profile());

      const result = await service.addCustomData('p1', 'payroll.id', 'secret-123');

      expect(result.customData).toEqual({ 'payroll.id': 'secret-123' });
      expect(events.publishCustomData).toHaveBeenCalledWith(
        'employee',
        'added',
        expect.objectContaining({ userId: 'u-admin' }),
        'payroll.id',
      );
    });

    it('rejects prototype keys, invalid keys, duplicates and unknown keys', async () => {
      repository.getById.mockResolvedValue(profile({ customData: { a: '1' } }));

      await expect(service.addCustomData('p1', '__proto__', 'x')).rejects.toThrow(BadRequestException);
      await expect(service.addCustomData('p1', 'bad key', 'x')).rejects.toThrow(BadRequestException);
      await expect(service.addCustomData('p1', 'a', 'x')).rejects.toThrow(ConflictException);
      await expect(service.updateCustomData('p1', 'missing', 'x')).rejects.toThrow(NotFoundException);
      await expect(service.deleteCustomData('p1', 'missing')).rejects.toThrow(NotFoundException);
    });

    it('updates and deletes existing keys', async () => {
      repository.getById.mockResolvedValue(profile({ customData: { a: '1', b: '2' } }));

      expect((await service.updateCustomData('p1', 'a', '9')).customData).toEqual({ a: '9', b: '2' });
      expect((await service.deleteCustomData('p1', 'b')).customData).toEqual({ a: '1' });
    });
  });

  describe('internal hourly cost rate', () => {
    it('stores the rate with its currency and other-currency rates, and names only the field in the webhook', async () => {
      repository.getById.mockResolvedValue(profile());
      repository.update.mockImplementation(async (_id: string, patch: object) => profile(patch as never));

      const detail = await service.update('p1', {
        hourlyCostRateNet: 55,
        hourlyCostRateCurrency: 'eur',
        hourlyCostRatePrices: [{ currency: 'CHF', amount: 52 }],
      });

      expect(repository.update).toHaveBeenCalledWith(
        'p1',
        expect.objectContaining({ hourlyCostRateNet: 55, hourlyCostRateCurrency: 'EUR' }),
      );
      expect(rates.replaceRates).toHaveBeenCalledWith('p1', [{ currency: 'CHF', amount: 52 }], 'EUR');
      expect(events.publishEmployee).toHaveBeenCalledWith('updated', expect.anything(), ['hourlyCostRate']);
      expect(rates.valuePendingHours).toHaveBeenCalledWith('t1');
      expect(detail.hourlyCostRateNet).toBe(55);
    });

    it('removes the rate and its other-currency rates with null', async () => {
      repository.getById.mockResolvedValue(profile({ hourlyCostRateNet: '55', hourlyCostRateCurrency: 'EUR' }));
      repository.update.mockImplementation(async (_id: string, patch: object) => profile(patch as never));

      await service.update('p1', { hourlyCostRateNet: null });

      expect(repository.update).toHaveBeenCalledWith(
        'p1',
        expect.objectContaining({ hourlyCostRateNet: null, hourlyCostRateCurrency: null }),
      );
      expect(rates.replaceRates).toHaveBeenCalledWith('p1', [], 'EUR');
    });

    it('does not touch rates or revalue on a plain field update', async () => {
      repository.getById.mockResolvedValue(profile());
      repository.update.mockImplementation(async (_id: string, patch: object) => profile(patch as never));

      await service.update('p1', { city: 'Hamburg' });

      expect(rates.replaceRates).not.toHaveBeenCalled();
      expect(rates.valuePendingHours).not.toHaveBeenCalled();
    });

    it('revalues a period of the employee and rejects a reversed range', async () => {
      repository.getById.mockResolvedValue(profile());
      rates.revalueHours.mockResolvedValue({ cleared: 4, valued: 4 });

      await expect(service.revalue('p1', { from: '2026-12-01', to: '2026-11-01' })).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.revalue('p1', { from: '2026-11-01' })).resolves.toEqual({ cleared: 4, valued: 4 });
      expect(rates.revalueHours).toHaveBeenCalledWith('t1', 'u-admin', { from: '2026-11-01' });
    });

    it('deletes the other-currency rates with the profile', async () => {
      repository.getById.mockResolvedValue(profile());

      await service.delete('p1');

      expect(rates.deleteAllRates).toHaveBeenCalledWith('p1');
    });
  });
});
