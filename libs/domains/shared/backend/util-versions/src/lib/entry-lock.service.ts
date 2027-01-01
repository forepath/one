import { setTimeout as wait } from 'node:timers/promises';

import { ConflictException, Injectable } from '@nestjs/common';
import { DataSource, type QueryRunner } from 'typeorm';

import { ENTRY_BUSY } from './versions.constants';

const RETRY_MS = 50;
const PATIENCE_MS = 10_000;

/**
 * Locks single entries in the database while they are compared and saved. All locks of a process share one connection,
 * so that slow changes cannot use up the connections that they need themselves. It is given back as soon as no lock is
 * left. If the process dies, the database releases the locks.
 */
@Injectable()
export class EntryLockService {
  private readonly waiting = new Map<string, Promise<void>>();
  private connection: Promise<QueryRunner> | null = null;
  private users = 0;
  private lastQuery: Promise<unknown> = Promise.resolve();

  constructor(private readonly dataSource: DataSource) {}

  async run<T>(key: string, work: () => Promise<T>, patienceMs = PATIENCE_MS): Promise<T> {
    const deadline = Date.now() + patienceMs;
    const release = await this.enterProcess(key, deadline);

    try {
      return await this.holdInDatabase(key, deadline, work);
    } finally {
      release();
    }
  }

  /** The database gives a lock to the same connection twice, so the process has to keep its own order. */
  private async enterProcess(key: string, deadline: number): Promise<() => void> {
    while (this.waiting.has(key)) {
      const isFree = await Promise.race([
        (this.waiting.get(key) as Promise<void>).then(() => true),
        wait(Math.max(0, deadline - Date.now()), false, { ref: false }),
      ]);

      if (!isFree) throw this.busy();
    }

    let leave: () => void = () => undefined;

    this.waiting.set(key, new Promise((resolve) => (leave = resolve)));

    return () => {
      this.waiting.delete(key);
      leave();
    };
  }

  private async holdInDatabase<T>(key: string, deadline: number, work: () => Promise<T>): Promise<T> {
    this.users += 1;

    try {
      while (!(await this.query('SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS "isDone"', key))) {
        if (Date.now() >= deadline) throw this.busy();

        await wait(RETRY_MS);
      }

      try {
        return await work();
      } finally {
        await this.query('SELECT pg_advisory_unlock(hashtextextended($1, 0)) AS "isDone"', key).catch(() => undefined);
      }
    } finally {
      this.users -= 1;

      if (this.users === 0) await this.disconnectIfIdle();
    }
  }

  /** One after another, because a connection answers only one question at a time. */
  private async query(sql: string, key: string): Promise<boolean> {
    const result = this.lastQuery.then(async () => {
      this.connection ??= this.connect();

      const connection = await this.connection;
      const [row] = (await connection.query(sql, [key])) as { isDone: boolean }[];

      return row.isDone;
    });

    this.lastQuery = result.catch((error: Error) => this.disconnect(error));

    return await result;
  }

  /** In the same order as the questions, so that nobody gets a connection that is just being given back. */
  private async disconnectIfIdle(): Promise<void> {
    this.lastQuery = this.lastQuery.then(() => (this.users === 0 ? this.disconnect() : undefined));
    await this.lastQuery;
  }

  private async connect(): Promise<QueryRunner> {
    const connection = this.dataSource.createQueryRunner();

    await connection.connect();

    return connection;
  }

  /** With an error the connection is closed for good, and its locks with it. */
  private async disconnect(error?: Error): Promise<void> {
    const connection = await this.connection?.catch(() => null);

    this.connection = null;
    await (connection as { release(error?: Error): Promise<void> } | null | undefined)?.release(error);
  }

  private busy(): ConflictException {
    return new ConflictException({
      statusCode: 409,
      code: ENTRY_BUSY,
      message: 'Somebody else is saving this entry right now',
    });
  }
}
