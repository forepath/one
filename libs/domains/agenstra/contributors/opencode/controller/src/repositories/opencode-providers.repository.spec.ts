import { OpencodeProvidersRepository } from './opencode-providers.repository';

describe('OpencodeProvidersRepository', () => {
  const query: Record<string, jest.Mock> = {
    ...Object.fromEntries(
      ['select', 'delete', 'where', 'andWhere', 'orderBy', 'addOrderBy', 'skip', 'take'].map((name) => [
        name,
        jest.fn().mockReturnThis(),
      ]),
    ),
    getCount: jest.fn(async () => 3),
    getMany: jest.fn(async () => [{ id: 'stale' }]),
    getManyAndCount: jest.fn(async () => [[{ id: 'openai' }], 1]),
    execute: jest.fn(async () => ({ affected: 1 })),
  };
  const table = {
    createQueryBuilder: jest.fn(() => query),
    findAndCount: jest.fn(async () => [[{ id: 'anthropic' }], 7]),
    query: jest.fn(async () => [] as object[]),
  };
  const repository = new OpencodeProvidersRepository(table as never);

  it('lists a page in the order of the names', async () => {
    await expect(repository.listPage({ limit: 20, offset: 40 })).resolves.toEqual({
      items: [{ id: 'anthropic' }],
      total: 7,
    });
    expect(table.findAndCount).toHaveBeenCalledWith({ order: { name: 'ASC', id: 'ASC' }, take: 20, skip: 40 });
  });

  it('compares the term with the same columns as the search index', async () => {
    await expect(repository.listPage({ search: 'ai', limit: 20, offset: 0 })).resolves.toMatchObject({ total: 1 });
    expect(query['andWhere']).toHaveBeenCalledWith(
      '(p.name ILIKE :agenstraSearchTerm OR p.id ILIKE :agenstraSearchTerm OR p.npm ILIKE :agenstraSearchTerm OR p.api ILIKE :agenstraSearchTerm)',
      { agenstraSearchTerm: '%ai%' },
    );
  });

  it('deletes what the catalog does not know any more', async () => {
    await expect(repository.deleteExcept(['openai'])).resolves.toEqual({ ids: ['stale'], removed: 1 });
    expect(query['where']).toHaveBeenCalledWith('id NOT IN (:...keepIds)', { keepIds: ['openai'] });
  });

  it('knows no status while the table is empty', async () => {
    await expect(repository.readModelStatus()).resolves.toEqual({ hasModels: false, hasStatus: false });
    await expect(repository.countWithModels()).resolves.toBe(3);
  });
});
