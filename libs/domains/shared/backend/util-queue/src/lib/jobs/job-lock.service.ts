import { Injectable, Logger, Optional } from '@nestjs/common';
import { DataSource, type QueryRunner } from 'typeorm';

export type ReleaseJobLock = () => Promise<void>;

/**
 * Keeps jobs that change the same thing apart, across queues and workers. Uses PostgreSQL advisory locks on one shared
 * connection per process, so locked jobs do not use up the connection pool.
 */
@Injectable()
export class JobLockService {
  private readonly logger = new Logger(JobLockService.name);
  /** Advisory locks belong to the connection, so this process has to tell its own jobs apart. */
  private readonly held = new Set<string>();
  private runner: Promise<QueryRunner> | undefined;

  constructor(@Optional() private readonly dataSource?: DataSource) {}

  /** Takes all keys or none. Undefined when another job holds one of them. */
  async acquire(keys: readonly string[]): Promise<ReleaseJobLock | undefined> {
    const wanted = [...new Set(keys)].sort();

    if (wanted.some((key) => this.held.has(key))) {
      return undefined;
    }

    for (const key of wanted) this.held.add(key);

    const locked: string[] = [];

    try {
      for (const key of wanted) {
        if (!(await this.tryLock(key))) {
          await this.release(wanted, locked);

          return undefined;
        }

        locked.push(key);
      }
    } catch (error) {
      await this.release(wanted, locked);
      throw error;
    }

    return () => this.release(wanted, locked);
  }

  private async tryLock(key: string): Promise<boolean> {
    if (!this.dataSource) {
      return true;
    }

    const runner = await this.connect(this.dataSource);

    try {
      const rows: Array<{ locked: boolean }> = await runner.query(
        'SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS locked',
        [key],
      );

      return rows?.[0]?.locked === true;
    } catch (error) {
      // The connection may be gone, and its locks with it: the next job starts with a new one.
      await this.disconnect();
      throw error;
    }
  }

  private async release(keys: readonly string[], locked: readonly string[]): Promise<void> {
    const runner = locked.length > 0 ? await this.runner?.catch(() => undefined) : undefined;

    if (runner) {
      for (const key of locked) {
        await runner.query('SELECT pg_advisory_unlock(hashtextextended($1, 0))', [key]).catch((error: Error) => {
          this.logger.error(`Releasing the job lock ${key} failed: ${error.message}`);
        });
      }
    }

    for (const key of keys) this.held.delete(key);

    // Nothing is locked any more: give the connection back, so that the application can also stop.
    if (this.held.size === 0) {
      await this.disconnect();
    }
  }

  private connect(dataSource: DataSource): Promise<QueryRunner> {
    this.runner ??= (async () => {
      const runner = dataSource.createQueryRunner();

      await runner.connect();

      return runner;
    })();

    return this.runner;
  }

  private async disconnect(): Promise<void> {
    const runner = this.runner;

    this.runner = undefined;
    await runner?.then((connected) => connected.release()).catch(() => undefined);
  }
}
