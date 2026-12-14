import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';

import { getRequiredTenantId } from '../../../utils/tenant-query.utils';
import { CONTAINER_MANAGER_HISTORY_MAX_POINTS } from '../constants/container-manager.constants';
import type { ContainerManagerStatsHistoryPointDto } from '../dto/container-manager.dto';
import {
  ContainerStatsSampleEntity,
  type ContainerStatsSamplePayload,
} from '../entities/container-stats-sample.entity';

@Injectable()
export class ContainerStatsSamplesRepository {
  constructor(
    @InjectRepository(ContainerStatsSampleEntity)
    private readonly repository: Repository<ContainerStatsSampleEntity>,
  ) {}

  async insertSample(params: {
    subscriptionId: string;
    itemId: string;
    containerId: string;
    collectedAt: Date;
    stats: ContainerStatsSamplePayload;
  }): Promise<void> {
    const entity = this.repository.create({
      tenantId: getRequiredTenantId(),
      subscriptionId: params.subscriptionId,
      itemId: params.itemId,
      containerId: params.containerId,
      collectedAt: params.collectedAt,
      stats: params.stats,
    });

    await this.repository.save(entity);
  }

  /** Time-based retention: deletes the item's samples collected before `before`. */
  async deleteOlderThan(itemId: string, before: Date): Promise<void> {
    await this.repository.delete({ tenantId: getRequiredTenantId(), itemId, collectedAt: LessThan(before) });
  }

  /**
   * History of one container inside the window, averaged into buckets of `bucketSeconds` by the database (a 30-day
   * window never loads the raw minute samples).
   */
  async findBucketedPoints(
    itemId: string,
    containerId: string,
    from: Date,
    to: Date,
    bucketSeconds: number,
  ): Promise<ContainerManagerStatsHistoryPointDto[]> {
    const rows: Array<Record<string, string | Date | null>> = await this.repository.query(
      `
      SELECT date_bin(make_interval(secs => $5), "collected_at", TIMESTAMP '2000-01-01') AS "bucket",
             avg(("stats"->>'cpuPercent')::double precision) AS "cpuPercent",
             avg(("stats"->>'memoryPercent')::double precision) AS "memoryPercent",
             avg(("stats"->>'memoryUsageBytes')::double precision) AS "memoryUsageBytes",
             max(("stats"->>'memoryLimitBytes')::double precision) AS "memoryLimitBytes",
             max(("stats"->>'blockReadBytes')::double precision) AS "blockReadBytes",
             max(("stats"->>'blockWriteBytes')::double precision) AS "blockWriteBytes",
             max(("stats"->>'networkRxBytes')::double precision) AS "networkRxBytes",
             max(("stats"->>'networkTxBytes')::double precision) AS "networkTxBytes"
      FROM "billing_container_stats_samples"
      WHERE "tenant_id" = $1 AND "item_id" = $2 AND "container_id" = $3 AND "collected_at" BETWEEN $4 AND $6
      GROUP BY 1
      ORDER BY 1
      `,
      [getRequiredTenantId(), itemId, containerId, from, bucketSeconds, to],
    );
    const num = (value: string | Date | null | undefined): number | null =>
      value == null || value instanceof Date ? null : Number(value);

    return rows.map((row) => ({
      timestamp: new Date(row['bucket'] as Date).toISOString(),
      cpuPercent: num(row['cpuPercent']),
      memoryPercent: num(row['memoryPercent']),
      memoryUsageBytes: num(row['memoryUsageBytes']),
      memoryLimitBytes: num(row['memoryLimitBytes']),
      blockReadBytes: num(row['blockReadBytes']),
      blockWriteBytes: num(row['blockWriteBytes']),
      networkRxBytes: num(row['networkRxBytes']),
      networkTxBytes: num(row['networkTxBytes']),
    }));
  }

  async findLatestPoints(
    itemId: string,
    containerId: string,
    limit = CONTAINER_MANAGER_HISTORY_MAX_POINTS,
  ): Promise<ContainerManagerStatsHistoryPointDto[]> {
    const rows = await this.repository.find({
      where: { tenantId: getRequiredTenantId(), itemId, containerId },
      order: { collectedAt: 'DESC' },
      take: limit,
    });

    return rows
      .slice()
      .reverse()
      .map((row) => ({
        timestamp: row.collectedAt.toISOString(),
        cpuPercent: row.stats.cpuPercent ?? null,
        memoryPercent: row.stats.memoryPercent ?? null,
        memoryUsageBytes: row.stats.memoryUsageBytes ?? null,
        memoryLimitBytes: row.stats.memoryLimitBytes ?? null,
        blockReadBytes: row.stats.blockReadBytes ?? null,
        blockWriteBytes: row.stats.blockWriteBytes ?? null,
        networkRxBytes: row.stats.networkRxBytes ?? null,
        networkTxBytes: row.stats.networkTxBytes ?? null,
      }));
  }
}
