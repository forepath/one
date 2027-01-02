import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import type { HostQuickSearchSource } from '@forepath/decabill/backend/util-contributor-host';
import { UserEntity } from '@forepath/identity/backend';
import type { SearchIndexSource } from '@forepath/search-index-api';
import { runWithTenantId } from '@forepath/shared/backend';
import { DataSource, type EntityTarget, type ObjectLiteral, SelectQueryBuilder } from 'typeorm';

import { CustomerRow } from './customer-row.testing';
import { SupplierRow } from './supplier-row.testing';

const TENANT = 'tenant-a';
const USER = 'aaaaaaaa-0000-4000-8000-000000000001';
const listEntities = (dir: string): EntityTarget<ObjectLiteral>[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);

    if (entry.isDirectory()) return listEntities(path);

    return entry.name.endsWith('.entity.ts')
      ? Object.values(require(path) as Record<string, unknown>).filter(
          (value): value is new () => ObjectLiteral => typeof value === 'function' && /Entity$/.test(value.name),
        )
      : [];
  });

/** Real SQL without a server: only the metadata of our tables is built. */
export async function createSqlDataSource(): Promise<DataSource> {
  const entities = [UserEntity, CustomerRow, SupplierRow, ...listEntities(join(__dirname, '../..'))] as never;
  const dataSource = new DataSource({ type: 'postgres', entities });

  await (dataSource as unknown as { buildMetadatas(): Promise<void> }).buildMetadatas();

  return dataSource;
}

/** SQL with its parameters in place. */
const textOf = (query: SelectQueryBuilder<ObjectLiteral>): string => {
  const [sql, parameters] = query.getQueryAndParameters();

  return sql.replace(/\$(\d+)/g, (_, position: string) => `'${String(parameters[Number(position) - 1])}'`);
};

/** What the quick search reads per kind, and the columns in which it looks for the text. */
export function readQuickSearchSql(
  dataSource: DataSource,
  sources: readonly HostQuickSearchSource[],
): Record<string, { sql: string; looksIn: string }> {
  return Object.fromEntries(
    sources.map((source) => {
      const query = runWithTenantId(TENANT, () => source.scoped({ dataSource, userId: USER }));
      const fields = Object.entries(source.select).filter((field): field is [string, string] => !!field[1]);

      fields.forEach(([name, column], position) =>
        position === 0 ? query.select(column, name) : query.addSelect(column, name),
      );

      return [
        `${source.area} ${source.type}`,
        {
          sql: textOf(query.orderBy(source.orderBy, 'DESC')),
          looksIn: [...source.columns, ...(source.addresses ?? [])].join(', '),
        },
      ];
    }),
  );
}

/** What the rebuild of the index reads per kind, from the second page on. */
export async function readIndexSql(
  dataSource: DataSource,
  sources: readonly SearchIndexSource[],
): Promise<Record<string, string>> {
  const found: Record<string, string> = {};
  const read = async function (this: SelectQueryBuilder<ObjectLiteral>): Promise<never> {
    throw new Error(textOf(this));
  };
  const spies = (['getMany', 'getRawAndEntities'] as const).map((method) =>
    jest.spyOn(SelectQueryBuilder.prototype, method).mockImplementation(read),
  );

  for (const { kind, listDocuments } of sources) {
    found[kind.entityType] = await listDocuments({ tenantId: TENANT, offset: 200, limit: 100 }).then(
      () => '',
      (error: Error) => error.message,
    );
  }

  spies.forEach((spy) => spy.mockRestore());

  return found;
}
