import type { Repository } from 'typeorm';

const NOW = new Date('2026-12-31T10:00:00.000Z');

interface RecordedTable {
  repository: Repository<never>;
  wheres: unknown[];
  written: Array<Record<string, unknown>>;
  sql: string[];
}

/** Records every condition and every written row. */
export function recordedTable(affected = 1): RecordedTable {
  const wheres: unknown[] = [];
  const written: Array<Record<string, unknown>> = [];
  const sql: string[] = [];
  const query = {
    ...Object.fromEntries(
      [
        'innerJoinAndSelect',
        'leftJoinAndSelect',
        'innerJoin',
        'update',
        'set',
        'orderBy',
        'select',
        'addSelect',
        'groupBy',
      ].map((name) => [name, () => query]),
    ),
    where: (text: string, params?: unknown) => (sql.push(text), wheres.push(params), query),
    andWhere: (text: string, params?: unknown) => (sql.push(text), params && wheres.push(params), query),
    getMany: async () => [],
    getRawMany: async () => [{ itemId: 'i', at: NOW }],
    execute: async () => ({ affected }),
  } as Record<string, (...args: never[]) => unknown>;
  const find = (result: unknown) => async (options: { where: unknown }) => {
    wheres.push(...[options.where].flat());

    return result;
  };
  const manager = {
    findOne: async (_entity: unknown, options: { where: unknown }) => (wheres.push(options.where), { name: 'Plan' }),
    update: async (_entity: unknown, where: unknown) => void wheres.push(where),
    transaction: async (run: (m: unknown) => Promise<void>) => run(manager),
  };
  const repository = {
    find: find([]),
    findOne: find(null),
    findAndCount: find([[], 0]),
    count: find(0),
    update: async (where: unknown) => (wheres.push(where), { affected }),
    delete: async (where: unknown) => void wheres.push(where),
    insert: async (row: Record<string, unknown>) => void written.push(row),
    create: (row: Record<string, unknown>) => row,
    save: async (row: Record<string, unknown>) => (written.push(row), row),
    createQueryBuilder: () => query,
    query: async (text: string, params: unknown[]) => (
      sql.push(text),
      wheres.push({ tenantId: params[0], key: params[1], max: params[4] }),
      affected ? [{ count: 1 }] : []
    ),
    manager,
  };

  return { repository: repository as unknown as Repository<never>, wheres, written, sql };
}

/** Every call reads or writes at least once, and always within the tenant. */
export async function expectOneTenant(
  calls: (repository: Repository<never>) => Array<() => Promise<unknown>>,
): Promise<void> {
  const { repository, wheres, written } = recordedTable();

  for (const call of calls(repository)) {
    const before = wheres.length + written.length;

    await call();
    expect(wheres.length + written.length).toBeGreaterThan(before);
  }

  for (const entry of [...wheres, ...written]) expect(entry).toMatchObject({ tenantId: 'default' });
}
