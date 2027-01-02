import type { DataSource } from 'typeorm';

import { RemovedContributorDataStore } from './removed-contributor-data';

describe('RemovedContributorDataStore', () => {
  const answers: Array<[part: string, rows: unknown[]]> = [
    [
      'FROM "migrations"',
      ['plugin__addon__acme__A', 'plugin__addon__acme-dns__A', 'plugin__addon__kept__A', 'plugin__odd'].map(
        (value) => ({
          value,
        }),
      ),
    ],
    [
      'pg_tables',
      ['app_acme_hosts', 'app_acme_dns_zones', 'app_acme_of_host', 'app_kept_things', 'users'].map((value) => ({
        value,
      })),
    ],
    ['pg_type', ['app_acme_hosts_state_enum', 'app_acme_of_host_kind_enum'].map((value) => ({ value }))],
    ['app_runs', [{ value: 2 }]],
    ['count(*)', [{ value: 5 }]],
  ];
  const query = jest.fn(async (sql: string, _parameters?: unknown[]) => {
    return answers.find(([part]) => sql.includes(part))?.[1] ?? [];
  });
  const manager = { query: jest.fn(async (_sql: string, _parameters?: unknown[]) => undefined) };
  const dataSource = {
    query,
    entityMetadatas: [{ tableName: 'app_acme_of_host' }],
    transaction: async (run: (runner: typeof manager) => Promise<void>) => run(manager),
  };
  const store = new RemovedContributorDataStore(dataSource as unknown as DataSource, {
    presentKeys: ['kept'],
    application: { id: 'app' },
    rows: [{ table: 'app_runs', keyColumn: 'source_key' }],
  });

  it('lists only data of contributors that are gone, never tables of others with a similar name', async () => {
    const [acme, dns, ...others] = await store.list();

    expect(others).toEqual([]);
    expect(acme).toEqual({
      key: 'acme',
      migrations: ['plugin__addon__acme__A'],
      tables: [{ name: 'app_acme_hosts', rows: 5 }],
      types: ['app_acme_hosts_state_enum'],
      rows: [{ table: 'app_runs', keyColumn: 'source_key', count: 2 }],
    });
    expect(dns.tables).toEqual([{ name: 'app_acme_dns_zones', rows: 5 }]);
  });

  it('deletes exactly what it has shown', async () => {
    const [acme] = await store.list();

    await store.delete(acme);

    expect(manager.query.mock.calls).toEqual([
      ['DROP TABLE "app_acme_hosts"'],
      ['DROP TYPE IF EXISTS "app_acme_hosts_state_enum"'],
      ['DELETE FROM "app_runs" WHERE "source_key" = $1', ['acme']],
      ['DELETE FROM "migrations" WHERE "name" = ANY($1)', [['plugin__addon__acme__A']]],
    ]);
  });
});
