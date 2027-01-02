import type { Logger } from '@nestjs/common';
import type { DataSource, MigrationInterface, QueryRunner } from 'typeorm';

import { type ContributorApplication, tablePrefixOf } from './contributor-application';
import type { Registration } from './registration.types';

export interface ContributorMigration {
  /** Name in the table `migrations`. It never changes, otherwise the migration would run again. */
  name: string;
  factory: new () => MigrationInterface;
  /** New tables have to start with this. Packages from before this rule do not have it. */
  tablePrefix?: string;
}

const KEY_PATTERN = /^[a-z][a-z0-9-]{0,63}$/;
const CLASS_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/;

export function contributorMigrationName(source: string, sourceKey: string, className: string): string {
  const key = sourceKey.trim().toLowerCase();

  if (!KEY_PATTERN.test(key)) throw new Error('Invalid plugin migration source key');

  if (!CLASS_NAME_PATTERN.test(className)) throw new Error('Invalid plugin migration class name');

  return `plugin__${source}__${key}__${className}`;
}

/** Migrations of areas and contributors. Those with a family keep the names that packages had before. */
export function contributorMigrationsOf(
  registrations: readonly Registration[],
  application: Pick<ContributorApplication, 'id' | 'tablePrefix'>,
): ContributorMigration[] {
  return registrations.flatMap(({ key, kind, family, migrations = [] }) =>
    migrations.map((factory) => ({
      name: contributorMigrationName(family ?? kind, key, factory.name),
      factory: factory as ContributorMigration['factory'],
      tablePrefix: tablePrefixOf(application, { key }),
    })),
  );
}

async function listTables(queryRunner: QueryRunner): Promise<string[]> {
  const sql = `SELECT "tablename" AS "name" FROM "pg_tables" WHERE "schemaname" = current_schema()`;

  return ((await queryRunner.query(sql)) as Array<{ name: string }>).map(({ name }) => name);
}

/** Runs the migration and refuses tables whose name does not show who they belong to. */
async function runWithTableCheck(
  queryRunner: QueryRunner,
  { factory, tablePrefix }: ContributorMigration,
): Promise<void> {
  const before = new Set(await listTables(queryRunner));

  await new factory().up(queryRunner);

  const foreign = (await listTables(queryRunner)).find(
    (table) => !before.has(table) && tablePrefix !== undefined && !table.startsWith(tablePrefix),
  );

  if (foreign) throw new Error(`It creates the table "${foreign}", its tables have to start with "${tablePrefix}"`);
}

async function runOne(dataSource: DataSource, migration: ContributorMigration, logger: Logger): Promise<void> {
  const { name } = migration;
  const queryRunner = dataSource.createQueryRunner();

  await queryRunner.connect();
  await queryRunner.startTransaction();

  try {
    const applied = (await queryRunner.query(`SELECT "name" FROM "migrations" WHERE "name" = $1`, [name])) as unknown[];

    if (applied.length > 0) {
      await queryRunner.rollbackTransaction();

      return;
    }

    await runWithTableCheck(queryRunner, migration);
    await queryRunner.query(`INSERT INTO "migrations"("timestamp", "name") VALUES ($1, $2)`, [Date.now(), name]);
    await queryRunner.commitTransaction();
    logger.log(`Applied plugin migration ${name}`);
  } catch (error) {
    await queryRunner.rollbackTransaction();
    logger.error(`Plugin migration failed: ${name}`);
    throw error;
  } finally {
    await queryRunner.release();
  }
}

/** Runs each migration once, in the given order and in a transaction of its own. */
export async function runContributorMigrations(
  dataSource: DataSource,
  migrations: readonly ContributorMigration[],
  logger: Logger,
): Promise<void> {
  const names = migrations.map(({ name }) => name);

  if (new Set(names).size !== names.length) throw new Error('Duplicate plugin migration registration');

  for (const migration of migrations) await runOne(dataSource, migration, logger);
}
