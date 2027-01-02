import type { DomainEntity } from '../entities/domain.entity';

import { DomainsRepository } from './domains.repository';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-a' }));

describe('DomainsRepository', () => {
  const query = {
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    getManyAndCount: jest.fn(async () => [[], 0]),
  };
  const table = {
    createQueryBuilder: () => query,
    findOne: jest.fn(),
    find: jest.fn(async () => []),
    count: jest.fn(async () => 0),
    update: jest.fn(async () => ({ affected: 1 })),
    create: (row: object) => row,
    save: jest.fn(async (row: object) => row),
  };
  const repository = new DomainsRepository(table as never);
  const domainOf = (): DomainEntity => ({ id: 'd1', tenantId: 'tenant-a', status: 'failed' }) as DomainEntity;

  beforeEach(() => jest.clearAllMocks());

  it('lists domains of the tenant within limits', async () => {
    await repository.list({ userId: 'u1', status: 'active', search: ' 100%_ ', limit: 5000, offset: -1 });

    expect(query.where).toHaveBeenCalledWith('domain.tenant_id = :tenantId', { tenantId: 'tenant-a' });
    expect(query.andWhere).toHaveBeenCalledWith('domain.user_id = :userId', { userId: 'u1' });
    expect(query.andWhere).toHaveBeenCalledWith('domain.status = :status', { status: 'active' });
    expect(query.andWhere).toHaveBeenCalledTimes(3);
    expect(query.take).toHaveBeenCalledWith(200);
    expect(query.skip).toHaveBeenCalledWith(0);
  });

  it('finds a domain only in its tenant and for its owner', async () => {
    table.findOne.mockResolvedValue(null);

    await expect(repository.getById('d1')).rejects.toMatchObject({ status: 404 });
    await expect(repository.getOwned('d1', 'u1')).rejects.toMatchObject({ status: 404 });
    await expect(repository.findBySubscription('s1')).resolves.toBeNull();
    await expect(repository.findLiveByName('example.org')).resolves.toBeNull();
    expect(table.findOne.mock.calls.map(([{ where }]) => where)).toEqual([
      { id: 'd1', tenantId: 'tenant-a' },
      { id: 'd1', userId: 'u1', tenantId: 'tenant-a' },
      { subscriptionId: 's1', tenantId: 'tenant-a' },
      { name: 'example.org', tenantId: 'tenant-a', status: expect.objectContaining({ _type: 'not' }) },
    ]);
  });

  it('counts a contact in every role', async () => {
    await repository.countByContact('c1');

    expect(table.count).toHaveBeenCalledWith({
      where: ['ownerContactId', 'adminContactId', 'techContactId', 'billingContactId'].map((role) =>
        expect.objectContaining({ tenantId: 'tenant-a', [role]: 'c1' }),
      ),
    });
  });

  it('lists what is due, the oldest first', async () => {
    await repository.listDue();

    expect(table.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ nextCheckAt: expect.objectContaining({ _type: 'lessThanOrEqual' }) }),
        order: { nextCheckAt: 'ASC' },
        take: 50,
      }),
    );
  });

  it('writes only the given columns', async () => {
    const domain = domainOf();

    await repository.update(domain, { privacy: true });

    expect(table.update).toHaveBeenCalledWith({ id: 'd1', tenantId: 'tenant-a' }, { privacy: true });
    expect(domain.privacy).toBe(true);
  });

  it('puts a refused order back once', async () => {
    const domain = domainOf();

    table.update.mockResolvedValueOnce({ affected: 0 });
    await expect(repository.reopen(domain, { errorCode: null })).resolves.toBe(false);
    expect(domain.status).toBe('failed');
    await expect(repository.reopen(domain, { errorCode: null })).resolves.toBe(true);
    expect(domain.status).toBe('ordered');
    expect(table.update).toHaveBeenLastCalledWith(
      { id: 'd1', tenantId: 'tenant-a', status: 'failed' },
      { errorCode: null, status: 'ordered' },
    );
  });

  it('gives a domain to one process at a time', async () => {
    await expect(repository.lock(domainOf())).resolves.toBe(true);
    expect(table.update).toHaveBeenCalledWith(
      [
        expect.objectContaining({ lockedUntil: expect.objectContaining({ _type: 'isNull' }) }),
        expect.objectContaining({ lockedUntil: expect.objectContaining({ _type: 'lessThan' }) }),
      ],
      { lockedUntil: expect.any(Date) },
    );
    table.update.mockResolvedValueOnce({ affected: 0 });
    await expect(repository.lock(domainOf())).resolves.toBe(false);

    await repository.unlock(domainOf());
    expect(table.update).toHaveBeenLastCalledWith({ id: 'd1', tenantId: 'tenant-a' }, { lockedUntil: null });
  });

  it('creates and counts domains of the tenant', async () => {
    await expect(repository.create({ name: 'example.org' })).resolves.toEqual({
      name: 'example.org',
      tenantId: 'tenant-a',
    });
    await repository.count('u1');
    expect(table.count).toHaveBeenCalledWith({ where: { tenantId: 'tenant-a', userId: 'u1' } });
  });
});
