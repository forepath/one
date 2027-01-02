import { listWithUserEmail, ofCustomersInTenant, tenantIndexSource } from './search-rows.utils';

const page = { tenantId: 'tenant-a', offset: 20, limit: 10 };

describe('rows for the search index', () => {
  it('are read page by page for the tenant', async () => {
    const find = jest.fn().mockResolvedValue([{ id: 'p-1' }]);
    const source = tenantIndexSource(
      { getRepository: () => ({ find }) } as never,
      { entityType: 'plans', fields: [] },
      class {},
      (row) => row as never,
    );

    await expect(source.listDocuments(page)).resolves.toEqual([{ id: 'p-1' }]);
    expect(find).toHaveBeenCalledWith({
      where: { tenantId: 'tenant-a' },
      order: { createdAt: 'ASC' },
      skip: 20,
      take: 10,
    });
  });

  it('belong to customers of the tenant', () => {
    const calls: unknown[] = [];
    const qb: Record<string, unknown> = { alias: 'offer' };

    for (const name of ['innerJoin', 'where', 'orderBy', 'skip', 'take']) {
      qb[name] = (...args: unknown[]) => {
        calls.push([name, ...args.filter((arg) => typeof arg !== 'function')]);

        return qb;
      };
    }

    ofCustomersInTenant(qb as never, 'offer.user_id', page);

    expect(calls).toEqual([
      ['innerJoin', 'user', 'user.id = offer.user_id'],
      ['where', 'user.tenant_id = :tenantId', { tenantId: 'tenant-a' }],
      ['orderBy', 'offer.createdAt', 'ASC'],
      ['skip', 20],
      ['take', 10],
    ]);
  });

  it('carry the email address of their customer', async () => {
    const qb = {
      addSelect: () => ({
        getRawAndEntities: async () => ({
          entities: [{ id: 'a' }, { id: 'b' }],
          raw: [{ userEmail: 'a@example.com' }],
        }),
      }),
    };

    await expect(listWithUserEmail(qb as never)).resolves.toEqual([
      { row: { id: 'a' }, userEmail: 'a@example.com' },
      { row: { id: 'b' }, userEmail: undefined },
    ]);
  });
});
