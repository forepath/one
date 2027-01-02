import { getTypeOrmOptionsForQueueRole, readDatabasePoolSize } from './typeorm-options-for-role';

describe('getTypeOrmOptionsForQueueRole', () => {
  const base = {
    type: 'postgres' as const,
    migrations: ['apps/example/migrations/*.ts'],
  };

  it('keeps migrations for api and all', () => {
    expect(getTypeOrmOptionsForQueueRole(base, 'api').migrations).toEqual(base.migrations);
    expect(getTypeOrmOptionsForQueueRole(base, 'all').migrations).toEqual(base.migrations);
  });

  it('clears migrations for worker and scheduler', () => {
    expect(getTypeOrmOptionsForQueueRole(base, 'worker').migrations).toEqual([]);
    expect(getTypeOrmOptionsForQueueRole(base, 'scheduler').migrations).toEqual([]);
  });

  it('limits the database connections in every role', () => {
    expect(getTypeOrmOptionsForQueueRole(base, 'worker')).toMatchObject({ poolSize: 20 });
    expect(getTypeOrmOptionsForQueueRole(base, 'api')).toMatchObject({ poolSize: 20 });
  });

  it.each([
    [undefined, 20],
    ['', 20],
    ['0', 20],
    ['many', 20],
    [' 50 ', 50],
  ])('reads DB_POOL_SIZE %p as %p', (raw, expected) => {
    expect(readDatabasePoolSize({ DB_POOL_SIZE: raw })).toBe(expected);
  });
});
