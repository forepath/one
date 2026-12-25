import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';

/** How long a change of a customer's charges waits for another one (an invoice run takes a few seconds). */
const LOCK_WAIT_MS = 60_000;
/** Each holder keeps one connection of the pool (10) and needs more for its work: some always stay free. */
const MAX_HOLDERS = 3;
const LOCK_KEY_PREFIX = 'customer-billing:';

/**
 * One change of a customer's charges at a time: invoicing open positions, manual invoices, price corrections and the
 * settlement at the end of a subscription. Each of them reads what is charged already and then issues a document;
 * two at once would charge the same period twice, or credit more than an invoice has left.
 */
@Injectable()
export class CustomerBillingLockService {
  private readonly logger = new Logger(CustomerBillingLockService.name);
  private holders = 0;

  constructor(private readonly dataSource: DataSource) {}

  /**
   * Runs `fn` while holding the customer's lock (session lock on a dedicated connection, always released). Not
   * reentrant: `fn` must not ask for the same lock again. Waiting never holds a pooled connection. Gives up with 503;
   * jobs run again.
   */
  async run<T>(userId: string, fn: () => Promise<T>): Promise<T> {
    const key = `${LOCK_KEY_PREFIX}${userId}`;
    const deadline = Date.now() + LOCK_WAIT_MS;

    for (let attempt = 1; ; attempt += 1) {
      if (this.holders < MAX_HOLDERS) {
        this.holders += 1;

        try {
          const result = await this.tryRun(key, fn);

          if (result) {
            return result.value;
          }
        } finally {
          this.holders -= 1;
        }
      }

      if (Date.now() >= deadline) {
        throw new ServiceUnavailableException('The charges of this customer are being processed; please try again');
      }

      await new Promise((resolve) => setTimeout(resolve, Math.min(50 * attempt, 500)));
    }
  }

  /** Undefined when another change holds the lock. */
  private async tryRun<T>(key: string, fn: () => Promise<T>): Promise<{ value: T } | undefined> {
    const runner = this.dataSource.createQueryRunner();

    try {
      await runner.connect();

      const rows: Array<{ locked: boolean }> = await runner.query(
        'SELECT pg_try_advisory_lock(hashtext($1)) AS locked',
        [key],
      );

      if (rows?.[0]?.locked !== true) {
        return undefined;
      }

      try {
        return { value: await fn() };
      } finally {
        await runner.query('SELECT pg_advisory_unlock(hashtext($1))', [key]).catch((error: Error) => {
          this.logger.error(`Releasing the lock ${key} failed: ${error.message}`);
        });
      }
    } finally {
      await runner.release();
    }
  }
}
