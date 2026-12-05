import { getTenantIdOrDefault, runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { Logger } from '@nestjs/common';
import type {
  DataSource,
  EntityManager,
  EntitySubscriberInterface,
  QueryRunner,
  TransactionCommitEvent,
  TransactionRollbackEvent,
} from 'typeorm';

interface PendingCallback {
  /** Transaction depth at registration (savepoints raise it): a rollback to a lower depth drops the callback. */
  depth: number;
  run: () => void;
}

const logger = new Logger('PublishAfterCommit');

/** Savepoint depth of a query runner (protected in TypeORM; 1 = outermost transaction). */
function depthOf(queryRunner: QueryRunner): number {
  const depth = (queryRunner as unknown as { transactionDepth?: unknown }).transactionDepth;

  return typeof depth === 'number' ? depth : 1;
}

const pending = new WeakMap<QueryRunner, PendingCallback[]>();

/**
 * Runs the callbacks queued by {@link publishAfterCommit} once the outermost transaction of a query runner committed
 * and drops them on rollback (a savepoint rollback drops only the callbacks registered inside it). Registered lazily
 * on the data source by the first queued callback.
 */
export class AfterCommitSubscriber implements EntitySubscriberInterface {
  afterTransactionCommit(event: TransactionCommitEvent): void {
    const queryRunner = event.queryRunner;

    if (queryRunner.isTransactionActive) {
      // Savepoint released: its callbacks now belong to the enclosing level, whose outcome decides.
      const depth = depthOf(queryRunner);

      for (const callback of pending.get(queryRunner) ?? []) {
        callback.depth = Math.min(callback.depth, depth);
      }

      return;
    }

    const callbacks = pending.get(queryRunner);

    pending.delete(queryRunner);

    for (const callback of callbacks ?? []) {
      runSafely(callback.run);
    }
  }

  afterTransactionRollback(event: TransactionRollbackEvent): void {
    const queryRunner = event.queryRunner;
    const callbacks = pending.get(queryRunner);

    if (!callbacks) {
      return;
    }

    if (!queryRunner.isTransactionActive) {
      pending.delete(queryRunner);

      return;
    }

    // Rolled back to a savepoint: only the callbacks registered inside it are gone.
    const kept = callbacks.filter((callback) => callback.depth <= depthOf(queryRunner));

    if (kept.length > 0) {
      pending.set(queryRunner, kept);
    } else {
      pending.delete(queryRunner);
    }
  }
}

function runSafely(run: () => void): void {
  try {
    run();
  } catch (error) {
    // Webhooks are best effort: a failing publish never affects the committed change.
    logger.warn(`Publishing after commit failed: ${(error as Error).message}`);
  }
}

function ensureSubscriber(dataSource: DataSource): boolean {
  const subscribers = dataSource?.subscribers;

  if (!Array.isArray(subscribers)) {
    return false;
  }

  if (!subscribers.some((subscriber) => subscriber instanceof AfterCommitSubscriber)) {
    subscribers.push(new AfterCommitSubscriber());
  }

  return true;
}

/**
 * Publishes (runs `publish`) only after the transaction of `manager` committed; nothing is published when it rolls
 * back. Without a manager or an active transaction the callback runs right away. The callback runs in the tenant
 * context of the caller; errors are logged and swallowed (webhooks are best effort).
 */
export function publishAfterCommit(manager: EntityManager | null | undefined, publish: () => void): void {
  const queryRunner = manager?.queryRunner;

  if (!queryRunner || !queryRunner.isTransactionActive || queryRunner.isReleased) {
    runSafely(publish);

    return;
  }

  if (!ensureSubscriber(queryRunner.dataSource)) {
    // No subscriber support (should not happen with a real data source): better early than never.
    runSafely(publish);

    return;
  }

  const tenantId = getTenantIdOrDefault();
  const callbacks = pending.get(queryRunner) ?? [];

  callbacks.push({
    depth: depthOf(queryRunner),
    run: () => runWithTenantId(tenantId, publish),
  });
  pending.set(queryRunner, callbacks);
}
