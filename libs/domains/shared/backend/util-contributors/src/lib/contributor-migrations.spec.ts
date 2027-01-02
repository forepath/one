import type { DataSource } from 'typeorm';

import { defineArea, defineContributor } from './contributor-application';
import {
  type ContributorMigration,
  contributorMigrationName,
  contributorMigrationsOf,
  runContributorMigrations,
} from './contributor-migrations';

class CreateAcme {
  up = jest.fn(async (runner: { query(sql: string): Promise<unknown> }) => void (await runner.query('CREATE')));
  down = jest.fn();
}

describe('migrations of contributors', () => {
  const migration = { name: 'plugin__addon__acme__CreateAcme', factory: CreateAcme as never };
  const logger = { log: jest.fn(), error: jest.fn() };
  const database = (applied: string[] = [], fails = false) => {
    const tables = [{ name: 'host_things' }];
    const runner = {
      connect: jest.fn(),
      startTransaction: jest.fn(),
      commitTransaction: jest.fn(),
      rollbackTransaction: jest.fn(),
      release: jest.fn(),
      query: jest.fn(async (sql: string, [name] = ['']) => {
        if (sql === 'CREATE' && fails) throw new Error('boom');

        if (sql === 'CREATE') tables.push({ name: 'app_acme_things' });

        if (sql.includes('pg_tables')) return [...tables];

        return sql.startsWith('SELECT') && applied.includes(name) ? [{ name }] : [];
      }),
    };

    return {
      runner,
      run: (migrations: ContributorMigration[]) =>
        runContributorMigrations(
          { createQueryRunner: () => runner } as unknown as DataSource,
          migrations,
          logger as never,
        ),
    };
  };

  it('keeps the names that packages had before', () => {
    const parts = { key: 'acme', migrations: [CreateAcme as never] };

    expect(
      contributorMigrationsOf(
        [
          defineContributor({ ...parts, family: 'addon', displayName: 'Acme', apiVersion: 1 }),
          defineArea(parts),
          defineArea({ key: 'plain' }),
        ],
        { id: 'app' },
      ).map(({ name, tablePrefix }) => [name, tablePrefix]),
    ).toEqual([
      ['plugin__addon__acme__CreateAcme', 'app_acme_'],
      ['plugin__area__acme__CreateAcme', 'app_acme_'],
    ]);
    expect(() => contributorMigrationName('addon', 'Ac me', 'X')).toThrow('source key');
    expect(() => contributorMigrationName('addon', 'acme', 'X;')).toThrow('class name');
  });

  it('runs each one once', async () => {
    const fresh = database();
    const done = database([migration.name]);

    await fresh.run([migration]);
    await done.run([migration]);

    expect(fresh.runner.query.mock.calls.map(([sql]) => sql.split(' ')[0])).toEqual([
      'SELECT',
      'SELECT',
      'CREATE',
      'SELECT',
      'INSERT',
    ]);
    expect(fresh.runner.commitTransaction).toHaveBeenCalledTimes(1);
    expect(done.runner.commitTransaction).not.toHaveBeenCalled();
    expect(done.runner.release).toHaveBeenCalledTimes(1);
  });

  it('takes everything back when one fails, and stops', async () => {
    const { runner, run } = database([], true);

    await expect(run([migration])).rejects.toThrow('boom');
    expect(runner.rollbackTransaction).toHaveBeenCalledTimes(1);
    expect(runner.release).toHaveBeenCalledTimes(1);
  });

  it('takes back tables that do not show who they belong to', async () => {
    const own = database();
    const foreign = database();

    await own.run([{ ...migration, tablePrefix: 'app_acme_' }]);
    await expect(foreign.run([{ ...migration, tablePrefix: 'app_other_' }])).rejects.toThrow('app_acme_things');
    expect(own.runner.commitTransaction).toHaveBeenCalledTimes(1);
    expect(foreign.runner.rollbackTransaction).toHaveBeenCalledTimes(1);
  });

  it('refuses two with the same name before running any', async () => {
    const { runner, run } = database();

    await expect(run([migration, migration])).rejects.toThrow('Duplicate');
    expect(runner.connect).not.toHaveBeenCalled();
  });
});
