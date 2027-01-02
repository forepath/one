import { DomainContactsRepository } from './domain-contacts.repository';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-a' }));

describe('DomainContactsRepository', () => {
  const table = {
    find: jest.fn(async () => []),
    findOne: jest.fn(),
    count: jest.fn(),
    create: (row: object) => row,
    save: jest.fn(async (row: object) => row),
    delete: jest.fn(),
  };
  const repository = new DomainContactsRepository(table as never);

  beforeEach(() => jest.clearAllMocks());

  it('reads only contacts of the tenant', async () => {
    await repository.listByUser('u1');
    await repository.listAll();
    await repository.listByIds(['c1']);
    await repository.findOwned('c1', 'u1');
    await repository.count('u1');
    await repository.count();

    expect(table.find.mock.calls.map(([query]: unknown[]) => (query as { where: object }).where)).toEqual([
      { tenantId: 'tenant-a', userId: 'u1' },
      { tenantId: 'tenant-a' },
      { tenantId: 'tenant-a', id: expect.objectContaining({ _type: 'in' }) },
    ]);
    expect(table.findOne).toHaveBeenCalledWith({ where: { id: 'c1', userId: 'u1', tenantId: 'tenant-a' } });
    expect(table.count.mock.calls).toEqual([
      [{ where: { tenantId: 'tenant-a', userId: 'u1' } }],
      [{ where: { tenantId: 'tenant-a' } }],
    ]);
  });

  it('asks nothing without ids', async () => {
    await expect(repository.listByIds([])).resolves.toEqual([]);
    expect(table.find).not.toHaveBeenCalled();
  });

  it('writes and deletes within the tenant', async () => {
    const data = { userId: 'u1', label: 'Ada', data: {} as never };

    await expect(repository.create(data)).resolves.toEqual({ ...data, tenantId: 'tenant-a' });
    await repository.delete('c1');
    expect(table.delete).toHaveBeenCalledWith({ id: 'c1', tenantId: 'tenant-a' });
  });
});
