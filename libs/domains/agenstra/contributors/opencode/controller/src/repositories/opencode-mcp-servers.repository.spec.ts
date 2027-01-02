import { OpencodeMcpServersRepository } from './opencode-mcp-servers.repository';

describe('OpencodeMcpServersRepository', () => {
  const query: Record<string, jest.Mock> = {
    ...Object.fromEntries(
      ['delete', 'where', 'andWhere', 'orderBy', 'addOrderBy', 'skip', 'take'].map((name) => [
        name,
        jest.fn().mockReturnThis(),
      ]),
    ),
    getManyAndCount: jest.fn(async () => [[{ name: 'a' }], 1]),
    execute: jest.fn(async () => ({ affected: 2 })),
  };
  const table = {
    createQueryBuilder: jest.fn(() => query),
    findAndCount: jest.fn(async () => [[], 0]),
    upsert: jest.fn(),
  };
  const repository = new OpencodeMcpServersRepository(table as never);
  const names = (count: number): string[] => Array.from({ length: count }, (_, index) => `server-${index}`);

  it('lists a page in the order of the titles', async () => {
    await repository.listPage({ limit: 20, offset: 0 });

    expect(table.findAndCount).toHaveBeenCalledWith({ order: { title: 'ASC', name: 'ASC' }, take: 20, skip: 0 });
  });

  it('searches names, titles, descriptions and the status', async () => {
    await expect(repository.listPage({ search: 'files', limit: 5, offset: 5 })).resolves.toEqual({
      items: [{ name: 'a' }],
      total: 1,
    });

    const [condition, parameters] = query['andWhere'].mock.calls[0];

    for (const column of ['s.name', 's.title', 's.description', 's.status']) {
      expect(condition).toContain(`${column} ILIKE :agenstraSearchTerm`);
    }

    expect(parameters).toEqual({ agenstraSearchTerm: '%files%' });
  });

  it('writes and deletes in parts that the database accepts', async () => {
    await repository.upsert(names(450).map((name) => ({ name })) as never);
    await expect(repository.deleteByNames(names(600))).resolves.toBe(4);

    expect(table.upsert.mock.calls.map(([rows]) => rows.length)).toEqual([200, 200, 50]);
    expect(query['where'].mock.calls.map(([, { names: part }]) => part.length)).toEqual([500, 100]);
  });
});
