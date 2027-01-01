import type { DataSourceOptions } from 'typeorm';

import type { QueueRole } from './queue-role';
import { getQueueRole, shouldRunMigrations } from './queue-role';

/**
 * Omits migration definitions for worker/scheduler roles so TypeORM does not load migration files on startup.
 */
export function getTypeOrmOptionsForQueueRole(
  config: DataSourceOptions,
  role: QueueRole = getQueueRole(),
): DataSourceOptions {
  const poolSize = readDatabasePoolSize();

  return shouldRunMigrations(role)
    ? ({ ...config, poolSize } as DataSourceOptions)
    : ({ ...config, poolSize, migrations: [] } as DataSourceOptions);
}

const DEFAULT_DATABASE_POOL_SIZE = 20;

/**
 * Database connections one process opens at most (`DB_POOL_SIZE`). Jobs that run at the same time share them, so a
 * worker with more parallel jobs needs more. All processes together must stay below `max_connections` of PostgreSQL.
 */
export function readDatabasePoolSize(env: NodeJS.ProcessEnv = process.env): number {
  const size = Number(env.DB_POOL_SIZE?.trim() || NaN);

  return Number.isInteger(size) && size > 0 ? size : DEFAULT_DATABASE_POOL_SIZE;
}
