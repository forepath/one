import { ContainerSwarmsRepository } from './container-swarms.repository';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-a' }));

describe('ContainerSwarmsRepository', () => {
  const builder = {
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    update: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
    getManyAndCount: jest.fn().mockResolvedValue([[{ id: 's1' }], 7]),
    execute: jest.fn(),
  };
  const table = {
    find: jest.fn().mockResolvedValue([{ id: 's1' }]),
    findOne: jest.fn(),
    count: jest.fn(),
    create: jest.fn((row: object) => row),
    save: jest.fn(async (row: object) => row),
    update: jest.fn(),
    delete: jest.fn(),
    createQueryBuilder: jest.fn(() => builder),
  };
  const repository = new ContainerSwarmsRepository(table as never);

  beforeEach(() => jest.clearAllMocks());

  it('pages through swarms; letters with a meaning in a search are only letters', async () => {
    await expect(repository.listPage({ userId: 'user-1', search: ' 50%_ ', limit: 10, offset: 20 })).resolves.toEqual({
      rows: [{ id: 's1' }],
      total: 7,
    });
    expect(builder.where).toHaveBeenCalledWith('swarm.tenant_id = :tenantId', { tenantId: 'tenant-a' });
    expect(builder.andWhere.mock.calls.map(([, values]) => values)).toEqual([
      { userId: 'user-1' },
      { search: '%50\\%\\_%' },
    ]);
  });

  it('works on the longest unchecked first', async () => {
    await expect(repository.listAllIds()).resolves.toEqual(['s1']);
    expect(table.find.mock.calls[0][0].order).toEqual({ lastCheckedAt: { direction: 'ASC', nulls: 'FIRST' } });
  });

  it('knows whether there are swarms, of a customer or at all', async () => {
    table.count.mockResolvedValueOnce(1).mockResolvedValueOnce(0);

    await expect(repository.exists('user-1')).resolves.toBe(true);
    await expect(repository.exists()).resolves.toBe(false);
    expect(table.count.mock.calls.map(([{ where }]) => where)).toEqual([
      { tenantId: 'tenant-a', userId: 'user-1' },
      { tenantId: 'tenant-a' },
    ]);
  });

  it('plans new swarms and keeps a dissolving one dissolving', async () => {
    await expect(repository.create({ name: 'shop' } as never)).resolves.toMatchObject({
      tenantId: 'tenant-a',
      state: 'planned',
      publishedPorts: [],
    });
    await repository.patch('s1', { state: 'active', error: 'x'.repeat(400) });
    await repository.patch('s1', { state: 'dissolving' });

    const [active, dissolving] = table.update.mock.calls;

    expect(active[0].state).toMatchObject({ _type: 'not', _value: 'dissolving' });
    expect(active[1].error).toHaveLength(300);
    expect(dissolving[0]).toEqual({ id: 's1', tenantId: 'tenant-a' });
  });

  it('gives a swarm to one process at a time', async () => {
    builder.execute.mockResolvedValueOnce({ affected: 1 }).mockResolvedValueOnce({ affected: 0 });

    await expect(repository.lease('s1', 'token', 1_500)).resolves.toBe(true);
    await expect(repository.lease('s1', 'token', 1_500)).resolves.toBe(false);
    expect(builder.set.mock.calls[0][0].leasedUntil()).toBe('now() + make_interval(secs => 2)');
    expect(builder.andWhere).toHaveBeenCalledWith(expect.stringContaining('lease_token = :token'), { token: 'token' });

    await repository.release('s1', 'token');
    expect(table.update).toHaveBeenCalledWith(
      { id: 's1', tenantId: 'tenant-a', leaseToken: 'token' },
      { leaseToken: null, leasedUntil: null },
    );
  });

  it('stays inside the tenant', async () => {
    await repository.findById('s1');
    await repository.findByIdAndUserId('s1', 'user-1');
    await repository.findByUserIdAndName('user-1', 'shop');
    await repository.listByUserId('user-1');
    await repository.delete('s1');

    for (const [{ where }] of [...table.findOne.mock.calls, ...table.find.mock.calls]) {
      expect(where.tenantId).toBe('tenant-a');
    }

    expect(table.delete).toHaveBeenCalledWith({ id: 's1', tenantId: 'tenant-a' });
    table.find.mockClear();
    await expect(repository.listByIds([])).resolves.toEqual([]);
    expect(table.find).not.toHaveBeenCalled();
  });
});
