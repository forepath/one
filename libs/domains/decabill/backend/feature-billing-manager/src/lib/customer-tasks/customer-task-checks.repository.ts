import type { CustomerTask } from '@forepath/decabill/backend/util-contributor-host';
import { ActionCenterSilenceEntity } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, LessThanOrEqual, MoreThan, type Repository } from 'typeorm';

import { customerTaskKey, customerTaskScopeKey } from './customer-tasks.utils';

type TaskRef = Pick<CustomerTask, 'type' | 'itemId'>;

/** What a customer has checked off, always for themselves only (see `customerTaskScopeKey`). */
@Injectable()
export class CustomerTaskChecksRepository {
  private readonly repository: Repository<ActionCenterSilenceEntity>;

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {
    this.repository = dataSource.getRepository(ActionCenterSilenceEntity);
  }

  /** End of each running check by task key. */
  async findActive(tenantId: string, userId: string, now: Date): Promise<ReadonlyMap<string, Date>> {
    const rows = await this.repository.find({
      where: { scopeKey: customerTaskScopeKey(tenantId), userId, until: MoreThan(now) },
    });

    return new Map(
      rows.flatMap((row) =>
        row.itemId && row.until ? [[customerTaskKey({ type: row.itemType, itemId: row.itemId }), row.until]] : [],
      ),
    );
  }

  async check(tenantId: string, userId: string, task: TaskRef, until: Date, now: Date): Promise<void> {
    const scopeKey = customerTaskScopeKey(tenantId);

    await this.repository.delete({ scopeKey, userId, until: LessThanOrEqual(now) });
    // The unique index is an expression index, which `upsert` cannot name. A second check moves the end.
    await this.dataSource.query(
      `INSERT INTO action_center_silences (scope_key, user_id, item_type, item_id, until, created_by_user_id)
       SELECT $1::varchar, $2::uuid, $3::varchar, $4::varchar, $5::timestamptz, $2::uuid
        WHERE NOT EXISTS (
          SELECT 1 FROM action_center_silences
           WHERE scope_key = $1::varchar AND user_id = $2::uuid AND item_type = $3::varchar AND item_id = $4::varchar
        )
       ON CONFLICT DO NOTHING`,
      [scopeKey, userId, task.type, task.itemId, until],
    );
    await this.repository.update({ scopeKey, userId, itemType: task.type, itemId: task.itemId }, { until });
  }

  async uncheck(tenantId: string, userId: string, task: TaskRef): Promise<void> {
    await this.repository.delete({
      scopeKey: customerTaskScopeKey(tenantId),
      userId,
      itemType: task.type,
      itemId: task.itemId,
    });
  }
}
