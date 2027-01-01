import { Injectable, type OnModuleInit, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type {
  DataSource,
  EntitySubscriberInterface,
  InsertEvent,
  ObjectLiteral,
  QueryRunner,
  RemoveEvent,
  UpdateEvent,
} from 'typeorm';

import { LiveRegistry } from './live-registry.service';
import { LiveService } from './live.service';
import type { LiveAction, LiveDefinition, LiveEntity } from './live.types';

interface Waiting {
  definition: LiveDefinition;
  id?: string;
  action: LiveAction;
}

/** TypeORM sets these itself with every change. */
const TIME_COLUMNS = ['updatedAt', 'createdAt'];

/**
 * Sends the notice for every change of a table that an area has declared, so that no route and no job can forget it.
 * Waits for the end of the transaction. A change by query, without an entity, only says that the area has changed;
 * where customers should see it at once, the service calls `changed` with the ids.
 */
@Injectable()
export class LiveChangesSubscriber implements EntitySubscriberInterface, OnModuleInit {
  private readonly waiting = new WeakMap<QueryRunner, Waiting[]>();

  constructor(
    private readonly registry: LiveRegistry,
    private readonly live: LiveService,
    @Optional() @InjectDataSource() private readonly dataSource?: DataSource,
  ) {}

  onModuleInit(): void {
    if (this.dataSource && !this.dataSource.subscribers.includes(this)) this.dataSource.subscribers.push(this);
  }

  afterInsert({ metadata, entity, queryRunner }: InsertEvent<ObjectLiteral>): void {
    this.note(queryRunner, metadata.target, entity, 'created');
  }

  afterUpdate({ metadata, entity, databaseEntity, updatedColumns, queryRunner }: UpdateEvent<ObjectLiteral>): void {
    const columns =
      updatedColumns.length > 0 ? updatedColumns.map(({ propertyName }) => propertyName) : Object.keys(entity ?? {});

    this.note(queryRunner, metadata.target, { ...databaseEntity, ...entity }, 'updated', columns);
  }

  afterRemove({ metadata, entity, databaseEntity, entityId, queryRunner }: RemoveEvent<ObjectLiteral>): void {
    const id = (entityId as ObjectLiteral | undefined)?.['id'] ?? entityId;

    this.note(queryRunner, metadata.target, { id, ...databaseEntity, ...entity }, 'deleted');
  }

  afterSoftRemove(event: RemoveEvent<ObjectLiteral>): void {
    this.afterRemove(event);
  }

  afterTransactionCommit({ queryRunner }: { queryRunner: QueryRunner }): void {
    if (queryRunner.isTransactionActive) return;

    const notes = this.waiting.get(queryRunner) ?? [];

    this.waiting.delete(queryRunner);
    notes.forEach((note) => this.send(note));
  }

  afterTransactionRollback({ queryRunner }: { queryRunner: QueryRunner }): void {
    if (!queryRunner.isTransactionActive) this.waiting.delete(queryRunner);
  }

  private note(
    queryRunner: QueryRunner,
    table: unknown,
    row: ObjectLiteral | undefined,
    action: LiveAction,
    columns?: readonly string[],
  ): void {
    for (const { definition, entity } of this.areasOf(table)) {
      if (columns && isQuiet(columns, entity)) continue;

      const id = row?.[entity.idColumn ?? 'id'] as unknown;
      // A changed line of an invoice is a changed invoice
      const note: Waiting = {
        definition,
        ...(typeof id === 'string' || typeof id === 'number' ? { id: String(id) } : {}),
        action: entity.idColumn ? 'updated' : action,
      };

      if (queryRunner.isTransactionActive) {
        this.waiting.set(queryRunner, [...(this.waiting.get(queryRunner) ?? []), note]);
      } else {
        this.send(note);
      }
    }
  }

  private send({ definition, id, action }: Waiting): void {
    this.live.changed(definition, { id, action });
  }

  private areasOf(table: unknown): { definition: LiveDefinition; entity: LiveEntity }[] {
    return this.registry
      .definitions()
      .flatMap((definition) =>
        (definition.entities ?? []).filter(({ entity }) => entity === table).map((entity) => ({ definition, entity })),
      );
  }
}

function isQuiet(columns: readonly string[], { quietColumns = [] }: LiveEntity): boolean {
  const meaningful = columns.filter((column) => !TIME_COLUMNS.includes(column));

  return quietColumns.length > 0 && meaningful.every((column) => (quietColumns as readonly string[]).includes(column));
}
