import { type ContributorApplication, tablePrefixOf } from '@forepath/shared/backend/util-contributors';
import type { DataSource } from 'typeorm';

import { CONTRIBUTOR_MIGRATION_NAME } from './constants/removed-contributors.constants';

/** A table of the application that keeps rows for contributors, for example the runs of their jobs. */
export interface ContributorRows {
  table: string;
  /** Column with the key of the contributor. */
  keyColumn: string;
}

export interface RemovedContributorOptions {
  /** Keys of everything that is built in or installed, also when it does not run. Its data is never touched. */
  presentKeys: readonly string[];
  /** Says how the table names of a contributor start. */
  application: Pick<ContributorApplication, 'id' | 'tablePrefix'>;
  /** Tables of the application with rows of contributors. */
  rows?: readonly ContributorRows[];
}

export interface RemovedContributorData {
  key: string;
  /** Names in the table `migrations`. Without them, a package that comes back creates its tables again. */
  migrations: readonly string[];
  tables: ReadonlyArray<{ name: string; rows: number }>;
  /** Types for columns with fixed values. */
  types: readonly string[];
  /** Rows in tables of the application. */
  rows: ReadonlyArray<ContributorRows & { count: number }>;
}

const quoted = (name: string): string => `"${name.replaceAll('"', '""')}"`;

/** Finds what contributors left behind that are neither built in nor installed any more, and deletes it. */
export class RemovedContributorDataStore {
  constructor(
    private readonly dataSource: DataSource,
    private readonly options: RemovedContributorOptions,
  ) {}

  /** Only contributors whose migrations have run here are known. Others never created tables. */
  async list(): Promise<RemovedContributorData[]> {
    const names = await this.column(
      `SELECT "name" AS "value" FROM "migrations" WHERE "name" LIKE 'plugin\\_\\_%' ORDER BY "id"`,
    );
    const removed = new Map<string, string[]>();

    for (const name of names) {
      const key = CONTRIBUTOR_MIGRATION_NAME.exec(name)?.[1];

      if (key && !this.options.presentKeys.includes(key)) removed.set(key, [...(removed.get(key) ?? []), name]);
    }

    const result: RemovedContributorData[] = [];
    const allKeys = [...this.options.presentKeys, ...removed.keys()];

    for (const [key, migrations] of removed) result.push(await this.describe(key, migrations, allKeys));

    return result;
  }

  /** Deletes exactly what {@link list} has shown, or nothing at all. */
  async delete(data: RemovedContributorData): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      // Without CASCADE: when a table of somebody else points here, nothing is deleted and the reason is shown.
      if (data.tables.length > 0) {
        await manager.query(`DROP TABLE ${data.tables.map(({ name }) => quoted(name)).join(', ')}`);
      }

      for (const type of data.types) await manager.query(`DROP TYPE IF EXISTS ${quoted(type)}`);

      for (const { table, keyColumn } of data.rows) {
        await manager.query(`DELETE FROM ${quoted(table)} WHERE ${quoted(keyColumn)} = $1`, [data.key]);
      }

      await manager.query(`DELETE FROM "migrations" WHERE "name" = ANY($1)`, [data.migrations]);
    });
  }

  private async describe(
    key: string,
    migrations: readonly string[],
    allKeys: readonly string[],
  ): Promise<RemovedContributorData> {
    const tables: Array<{ name: string; rows: number }> = [];
    const rows: Array<ContributorRows & { count: number }> = [];

    for (const name of await this.listOwnNames(key, 'table', allKeys)) {
      tables.push({ name, rows: await this.count(`SELECT count(*)::int AS "value" FROM ${quoted(name)}`) });
    }

    for (const place of this.options.rows ?? []) {
      const sql = `SELECT count(*)::int AS "value" FROM ${quoted(place.table)} WHERE ${quoted(place.keyColumn)} = $1`;
      const count = await this.count(sql, [key]);

      if (count > 0) rows.push({ ...place, count });
    }

    return { key, migrations, tables, types: await this.listOwnNames(key, 'type', allKeys), rows };
  }

  /** The key of a contributor can be the start of a longer one, so names that belong to others are left out. */
  private async listOwnNames(key: string, kind: 'table' | 'type', allKeys: readonly string[]): Promise<string[]> {
    const { application } = this.options;
    const prefix = tablePrefixOf(application, { key });
    const tablesOfOthers = this.dataSource.entityMetadatas.map(({ tableName }) => tableName);
    const longerPrefixes = allKeys
      .map((other) => tablePrefixOf(application, { key: other }))
      .filter((other) => other !== prefix && other.startsWith(prefix));
    const names = await this.column(
      kind === 'table'
        ? `SELECT "tablename" AS "value" FROM "pg_tables" WHERE "schemaname" = current_schema() ORDER BY 1`
        : `SELECT "typname" AS "value" FROM "pg_type" WHERE "typtype" = 'e' AND "typnamespace" = current_schema()::regnamespace ORDER BY 1`,
    );

    return names.filter(
      (name) =>
        name.startsWith(prefix) &&
        !longerPrefixes.some((other) => name.startsWith(other)) &&
        !tablesOfOthers.some((table) => name === table || (kind === 'type' && name.startsWith(`${table}_`))),
    );
  }

  private async column(sql: string): Promise<string[]> {
    return ((await this.dataSource.query(sql)) as Array<{ value: string }>).map(({ value }) => value);
  }

  private async count(sql: string, parameters?: unknown[]): Promise<number> {
    const [row] = (await this.dataSource.query(sql, parameters)) as Array<{ value: number }>;

    return Number(row?.value ?? 0);
  }
}
