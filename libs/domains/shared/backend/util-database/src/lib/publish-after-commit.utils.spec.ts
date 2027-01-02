import { getTenantIdOrDefault, runWithTenantId } from '@forepath/shared/backend/util-http-context';
import type { EntityManager, QueryRunner } from 'typeorm';

import { AfterCommitSubscriber, publishAfterCommit } from './publish-after-commit.utils';

/** Minimal query runner that mimics TypeORM's commit / rollback broadcasts (depth decremented before broadcast). */
function createFakeRunner() {
  const dataSource = { subscribers: [] as unknown[] };
  const runner = {
    dataSource,
    isTransactionActive: false,
    isReleased: false,
    transactionDepth: 0,
  };
  const broadcast = (hook: 'afterTransactionCommit' | 'afterTransactionRollback') => {
    for (const subscriber of dataSource.subscribers as AfterCommitSubscriber[]) {
      subscriber[hook]({ queryRunner: runner as unknown as QueryRunner } as never);
    }
  };

  return {
    dataSource,
    manager: { queryRunner: runner } as unknown as EntityManager,
    start() {
      runner.isTransactionActive = true;
      runner.transactionDepth += 1;
    },
    commit() {
      runner.transactionDepth -= 1;
      runner.isTransactionActive = runner.transactionDepth > 0;
      broadcast('afterTransactionCommit');
    },
    rollback() {
      runner.transactionDepth -= 1;
      runner.isTransactionActive = runner.transactionDepth > 0;
      broadcast('afterTransactionRollback');
    },
  };
}

describe('publishAfterCommit', () => {
  it('runs immediately without a manager or an active transaction', () => {
    const publish = jest.fn();

    publishAfterCommit(undefined, publish);
    publishAfterCommit({} as EntityManager, publish);
    publishAfterCommit(createFakeRunner().manager, publish);

    expect(publish).toHaveBeenCalledTimes(3);
  });

  it('defers until the transaction committed and registers the subscriber once', () => {
    const fake = createFakeRunner();
    const publish = jest.fn();

    fake.start();
    publishAfterCommit(fake.manager, publish);
    publishAfterCommit(fake.manager, publish);

    expect(publish).not.toHaveBeenCalled();
    expect(fake.dataSource.subscribers).toHaveLength(1);

    fake.commit();

    expect(publish).toHaveBeenCalledTimes(2);

    // Nothing is replayed by a later transaction on the same runner.
    fake.start();
    fake.commit();
    expect(publish).toHaveBeenCalledTimes(2);
  });

  it('drops callbacks on rollback', () => {
    const fake = createFakeRunner();
    const publish = jest.fn();

    fake.start();
    publishAfterCommit(fake.manager, publish);
    fake.rollback();
    fake.start();
    fake.commit();

    expect(publish).not.toHaveBeenCalled();
  });

  it('keeps outer callbacks when only a savepoint rolls back', () => {
    const fake = createFakeRunner();
    const outer = jest.fn();
    const inner = jest.fn();

    fake.start();
    publishAfterCommit(fake.manager, outer);
    fake.start();
    publishAfterCommit(fake.manager, inner);
    fake.rollback();
    fake.commit();

    expect(outer).toHaveBeenCalledTimes(1);
    expect(inner).not.toHaveBeenCalled();
  });

  it('waits for the outer commit after a savepoint was released, and drops it if the outer rolls back', () => {
    const fake = createFakeRunner();
    const released = jest.fn();

    fake.start();
    fake.start();
    publishAfterCommit(fake.manager, released);
    fake.commit();
    expect(released).not.toHaveBeenCalled();

    // A later savepoint rollback at the same depth must not drop the released callback.
    fake.start();
    fake.rollback();
    fake.commit();
    expect(released).toHaveBeenCalledTimes(1);

    const lost = jest.fn();

    fake.start();
    fake.start();
    publishAfterCommit(fake.manager, lost);
    fake.commit();
    fake.rollback();
    expect(lost).not.toHaveBeenCalled();
  });

  it('runs in the tenant of the caller and swallows publish errors', () => {
    const fake = createFakeRunner();
    const seen: string[] = [];

    fake.start();
    runWithTenantId('tenant-a', () => {
      publishAfterCommit(fake.manager, () => {
        throw new Error('boom');
      });
      publishAfterCommit(fake.manager, () => seen.push(getTenantIdOrDefault()));
    });

    expect(() => runWithTenantId('tenant-b', () => fake.commit())).not.toThrow();
    expect(seen).toEqual(['tenant-a']);
  });
});
