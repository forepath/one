import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, LessThan, Repository } from 'typeorm';

import { AddonMetricSampleEntity } from './addon-metric-sample.entity';

@Injectable()
export class AddonMetricSamplesRepository {
  constructor(
    @InjectRepository(AddonMetricSampleEntity)
    private readonly repository: Repository<AddonMetricSampleEntity>,
  ) {}

  async insertMany(rows: Array<Omit<AddonMetricSampleEntity, 'id' | 'tenantId' | 'createdAt'>>): Promise<void> {
    if (rows.length === 0) return;

    const tenantId = getRequiredTenantId();

    await this.repository.insert(rows.map((row) => ({ ...row, tenantId })));
  }

  /** Samples of one subscription add-on inside the window, oldest first (tenant-filtered). */
  async findInWindow(subscriptionAddonId: string, from: Date, to: Date): Promise<AddonMetricSampleEntity[]> {
    return await this.repository.find({
      where: { tenantId: getRequiredTenantId(), subscriptionAddonId, collectedAt: Between(from, to) },
      order: { collectedAt: 'ASC' },
      take: 50_000,
    });
  }

  /** Retention: deletes samples older than `before` (all tenants). Returns the number of deleted rows. */
  async deleteOlderThan(before: Date): Promise<number> {
    const result = await this.repository.delete({ collectedAt: LessThan(before) });

    return result.affected ?? 0;
  }
}
