import { DomainTldsRepository } from './domain-tlds.repository';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-a' }));

describe('DomainTldsRepository', () => {
  const inside = { upsert: jest.fn(), delete: jest.fn() };
  const table = {
    find: jest.fn(async () => []),
    findOne: jest.fn(),
    manager: {
      transaction: async (run: (manager: object) => Promise<void>) => await run({ getRepository: () => inside }),
    },
  };
  const repository = new DomainTldsRepository(table as never);

  beforeEach(() => jest.clearAllMocks());

  it('lists the endings of registrars', async () => {
    await expect(repository.list([])).resolves.toEqual([]);
    expect(table.find).not.toHaveBeenCalled();

    await repository.list(['opensrs'], 'com');
    expect(table.find).toHaveBeenCalledWith({
      where: { tenantId: 'tenant-a', providerId: expect.objectContaining({ _type: 'in' }), tld: 'com' },
      order: { tld: 'ASC' },
    });
  });

  it('knows how old a price list is', async () => {
    const updatedAt = new Date();

    table.findOne.mockResolvedValueOnce({ updatedAt }).mockResolvedValueOnce(null);

    await expect(repository.newest('opensrs')).resolves.toBe(updatedAt);
    await expect(repository.newest('opensrs')).resolves.toBeNull();
  });

  it('replaces a list in parts and removes endings that are gone', async () => {
    const updatedAt = new Date();
    const rows = Array.from({ length: 501 }, (_, index) => ({ tld: `t${index}`, updatedAt }));

    await repository.replace('opensrs', rows as never);

    expect(inside.upsert.mock.calls.map(([part]) => part.length)).toEqual([500, 1]);
    expect(inside.upsert.mock.calls[0][0][0]).toMatchObject({ tld: 't0', tenantId: 'tenant-a' });
    expect(inside.delete).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      providerId: 'opensrs',
      updatedAt: expect.objectContaining({ _type: 'lessThan', _value: updatedAt }),
    });
  });
});
