import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';

import { AlertCounterEntity } from '../entities/alert-counter.entity';

/** Counters of limits of the current tenant. */
@Injectable()
export class AlertCountersRepository {
  constructor(
    @InjectRepository(AlertCounterEntity)
    private readonly repository: Repository<AlertCounterEntity>,
  ) {}

  /** Counts one more within the period; false when the limit is reached (one statement: requests at once count too). */
  async take(key: string, max: number, periodMs: number, now: Date): Promise<boolean> {
    const rows: unknown[] = await this.repository.query(
      `INSERT INTO "billing_alert_counters" AS c ("tenant_id", "key", "count", "expires_at") VALUES ($1, $2, 1, $3)
       ON CONFLICT ("tenant_id", "key") DO UPDATE SET
         "count" = CASE WHEN c."expires_at" <= $4 THEN 1 ELSE c."count" + 1 END,
         "expires_at" = CASE WHEN c."expires_at" <= $4 THEN EXCLUDED."expires_at" ELSE c."expires_at" END
       WHERE c."expires_at" <= $4 OR c."count" < $5
       RETURNING "count"`,
      [getRequiredTenantId(), key, new Date(now.getTime() + periodMs), now, max],
    );

    return rows.length > 0;
  }

  async deleteExpired(now: Date): Promise<void> {
    await this.repository.delete({ tenantId: getRequiredTenantId(), expiresAt: LessThan(now) });
  }
}
