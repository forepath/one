import { runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { NotFoundException } from '@nestjs/common';

import { CustomerProfilesRepository } from './customer-profiles.repository';

const createMockQueryBuilder = () => ({
  innerJoin: jest.fn().mockReturnThis(),
  leftJoin: jest.fn().mockReturnThis(),
  select: jest.fn().mockReturnThis(),
  where: jest.fn().mockReturnThis(),
  andWhere: jest.fn().mockReturnThis(),
  orderBy: jest.fn().mockReturnThis(),
  take: jest.fn().mockReturnThis(),
  skip: jest.fn().mockReturnThis(),
  getCount: jest.fn(),
  getMany: jest.fn(),
  getOne: jest.fn(),
});

describe('CustomerProfilesRepository', () => {
  let mockQueryBuilder: ReturnType<typeof createMockQueryBuilder>;
  let mockRepository: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    delete: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let repository: CustomerProfilesRepository;

  beforeEach(() => {
    jest.resetAllMocks();
    mockQueryBuilder = createMockQueryBuilder();
    mockRepository = {
      findOne: jest.fn(),
      create: jest.fn((dto) => dto),
      save: jest.fn(async (entity) => entity),
      delete: jest.fn(),
      createQueryBuilder: jest.fn().mockReturnValue(mockQueryBuilder),
    };
    repository = new CustomerProfilesRepository(mockRepository as never);
  });

  it('findByUserId returns profile for tenant', async () => {
    const profile = { id: 'profile-1', userId: 'user-1' };

    mockQueryBuilder.getOne.mockResolvedValue(profile);

    await expect(runWithTenantId('default', () => repository.findByUserId('user-1'))).resolves.toEqual(profile);
    expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith('user.tenant_id = :tenantId', { tenantId: 'default' });
  });

  it('getById throws when missing', async () => {
    mockQueryBuilder.getOne.mockResolvedValue(null);

    await expect(repository.getById('missing')).rejects.toThrow(NotFoundException);
  });

  it('listPage returns paginated profiles', async () => {
    const items = [{ id: 'profile-1' }];

    mockQueryBuilder.getCount.mockResolvedValue(1);
    mockQueryBuilder.getMany.mockResolvedValue(items);

    const result = await repository.listPage(10, 0);

    expect(result).toEqual({ items, total: 1 });
    expect(mockQueryBuilder.select).toHaveBeenCalled();
    expect(mockQueryBuilder.select.mock.calls[0][0]).not.toEqual(
      expect.arrayContaining([expect.stringContaining('customData')]),
    );
  });

  it('create saves profile', async () => {
    const dto = { userId: 'user-1', firstName: 'Jane' };
    const result = await repository.create(dto);

    expect(result).toEqual(dto);
    expect(mockRepository.save).toHaveBeenCalled();
  });

  it('update merges profile fields', async () => {
    const profile = { id: 'profile-1', userId: 'user-1', country: 'US' };

    mockQueryBuilder.getOne.mockResolvedValue(profile);

    const result = await repository.update('profile-1', { country: 'DE' });

    expect(result.country).toBe('DE');
  });

  it('delete removes profile', async () => {
    mockQueryBuilder.getOne.mockResolvedValue({ id: 'profile-1' });

    await repository.delete('profile-1');

    expect(mockRepository.delete).toHaveBeenCalledWith('profile-1');
  });

  it('reads the currencies of many customers, also inside a transaction', async () => {
    const rows = [{ userId: 'u1', currency: 'USD' }];
    const manager = { query: jest.fn().mockResolvedValue(rows) };

    await expect(repository.listBillingCurrencies(['u1', 'u2'], manager as never)).resolves.toBe(rows);
    expect(manager.query).toHaveBeenCalledWith(expect.stringContaining('billing_currency IS NOT NULL'), [['u1', 'u2']]);
  });

  it('finds the customers of changed profiles in the own tenant only', async () => {
    mockQueryBuilder.getMany.mockResolvedValue([{ id: 'p1', userId: 'u1' }]);

    await expect(runWithTenantId('acme', () => repository.listOwners(['p1']))).resolves.toEqual([
      { id: 'p1', userId: 'u1' },
    ]);
    expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith('user.tenant_id = :tenantId', { tenantId: 'acme' });
    await expect(repository.listOwners([])).resolves.toEqual([]);
  });
});
