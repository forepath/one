import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, LessThan, Repository } from 'typeorm';

import { AlertHostSampleEntity } from '../entities/alert-host-sample.entity';
import type { AlertHostSample } from '../types/alert-host-sample.types';

/** Server metrics that the add-on collected itself. */
@Injectable()
export class AlertHostSamplesRepository {
  constructor(
    @InjectRepository(AlertHostSampleEntity)
    private readonly samples: Repository<AlertHostSampleEntity>,
  ) {}

  async addSample(subscriptionItemId: string, collectedAt: Date, metrics: AlertHostSample): Promise<void> {
    await this.samples.insert({ subscriptionItemId, collectedAt, metrics, tenantId: getRequiredTenantId() });
  }

  async listInRange(subscriptionItemId: string, from: Date, to: Date): Promise<AlertHostSampleEntity[]> {
    return await this.samples.find({
      where: { subscriptionItemId, tenantId: getRequiredTenantId(), collectedAt: Between(from, to) },
      order: { collectedAt: 'ASC' },
      take: 20_000,
    });
  }

  async deleteSamplesBefore(before: Date): Promise<void> {
    await this.samples.delete({ tenantId: getRequiredTenantId(), collectedAt: LessThan(before) });
  }
}
