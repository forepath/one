import type { DataSource, InsertEvent, ObjectLiteral, QueryRunner, RemoveEvent, UpdateEvent } from 'typeorm';

import { live, liveEntity } from './live';
import { LiveChangesSubscriber } from './live-changes.subscriber';
import { LiveRegistry } from './live-registry.service';
import type { LiveService } from './live.service';
import type { LiveAccess } from './live.types';

class InvoiceEntity {
  id!: string;
  status!: string;
  checkedAt!: Date;
}
class InvoiceLineEntity {
  id!: string;
  invoiceId!: string;
}
class OtherEntity {}
class Access implements LiveAccess {
  canReadAll(): boolean {
    return true;
  }

  async readersOf(): Promise<ReadonlyMap<string, readonly string[]>> {
    return new Map();
  }
}

const INVOICES = live('invoices', {
  access: Access,
  scope: 'invoices:read',
  entities: [
    liveEntity(InvoiceEntity, { quietColumns: ['checkedAt'] }),
    liveEntity(InvoiceLineEntity, { idColumn: 'invoiceId' }),
  ],
});
const event = <T>(target: unknown, queryRunner: object, rest: object): T =>
  ({ metadata: { target }, queryRunner, updatedColumns: [], ...rest }) as T;
const columns = (...names: string[]) => names.map((propertyName) => ({ propertyName }));

describe('LiveChangesSubscriber', () => {
  const changed = jest.fn();
  const subscribers: unknown[] = [];
  let subscriber: LiveChangesSubscriber;

  beforeEach(() => {
    changed.mockClear();
    subscribers.length = 0;

    const registry = new LiveRegistry();

    registry.register(INVOICES, new Access());
    subscriber = new LiveChangesSubscriber(
      registry,
      { changed } as unknown as LiveService,
      { subscribers } as unknown as DataSource,
    );
    subscriber.onModuleInit();
  });

  it('listens to the database once', () => {
    subscriber.onModuleInit();

    expect(subscribers).toEqual([subscriber]);
  });

  it('waits for the end of the transaction', () => {
    const queryRunner = { isTransactionActive: true };

    subscriber.afterInsert(event<InsertEvent<ObjectLiteral>>(InvoiceEntity, queryRunner, { entity: { id: '1' } }));
    subscriber.afterInsert(event<InsertEvent<ObjectLiteral>>(OtherEntity, queryRunner, { entity: { id: '5' } }));
    // The end of an inner transaction does not count
    subscriber.afterTransactionCommit({ queryRunner: queryRunner as QueryRunner });
    expect(changed).not.toHaveBeenCalled();

    queryRunner.isTransactionActive = false;
    subscriber.afterTransactionCommit({ queryRunner: queryRunner as QueryRunner });
    expect(changed.mock.calls).toEqual([[INVOICES, { id: '1', action: 'created' }]]);
  });

  it('forgets changes that were taken back', () => {
    const queryRunner = { isTransactionActive: true };

    subscriber.afterInsert(event<InsertEvent<ObjectLiteral>>(InvoiceEntity, queryRunner, { entity: { id: '1' } }));
    queryRunner.isTransactionActive = false;
    subscriber.afterTransactionRollback({ queryRunner: queryRunner as QueryRunner });
    subscriber.afterTransactionCommit({ queryRunner: queryRunner as QueryRunner });

    expect(changed).not.toHaveBeenCalled();
  });

  it('reports a changed line as a change of the invoice', () => {
    subscriber.afterRemove(
      event<RemoveEvent<ObjectLiteral>>(InvoiceLineEntity, {}, { databaseEntity: { id: 'l', invoiceId: '7' } }),
    );

    expect(changed.mock.calls).toEqual([[INVOICES, { id: '7', action: 'updated' }]]);
  });

  it('only names the area after a change by query', () => {
    subscriber.afterUpdate(event<UpdateEvent<ObjectLiteral>>(InvoiceEntity, {}, { entity: { status: 'paid' } }));

    expect(changed.mock.calls).toEqual([[INVOICES, { id: undefined, action: 'updated' }]]);
  });

  it('stays silent if only quiet columns have changed', () => {
    const entity = { id: '1' };

    subscriber.afterUpdate(
      event(
        InvoiceEntity,
        {},
        { entity, updatedColumns: columns('checkedAt', 'updatedAt') },
      ) as UpdateEvent<ObjectLiteral>,
    );
    expect(changed).not.toHaveBeenCalled();

    subscriber.afterUpdate(
      event(
        InvoiceEntity,
        {},
        { entity, updatedColumns: columns('checkedAt', 'status') },
      ) as UpdateEvent<ObjectLiteral>,
    );
    expect(changed).toHaveBeenCalledTimes(1);
  });
});
