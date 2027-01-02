import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThan, MoreThan, Not, Repository } from 'typeorm';

import { AlertDeliveryEntity } from '../entities/alert-delivery.entity';

/** Messages to channels of the current tenant. */
@Injectable()
export class AlertDeliveriesRepository {
  constructor(
    @InjectRepository(AlertDeliveryEntity)
    private readonly repository: Repository<AlertDeliveryEntity>,
  ) {}

  async findById(id: string): Promise<AlertDeliveryEntity | null> {
    return await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });
  }

  async listByIncidents(ids: readonly string[]): Promise<AlertDeliveryEntity[]> {
    return ids.length === 0
      ? []
      : await this.repository.find({
          where: { incidentId: In([...ids]), tenantId: getRequiredTenantId() },
          order: { createdAt: 'ASC' },
        });
  }

  async countSince(channelId: string, since: Date): Promise<number> {
    return await this.repository.count({
      where: { channelId, tenantId: getRequiredTenantId(), createdAt: MoreThan(since), status: Not('skipped') },
    });
  }

  async create(data: Partial<AlertDeliveryEntity>): Promise<AlertDeliveryEntity> {
    return await this.repository.save(this.repository.create({ ...data, tenantId: getRequiredTenantId() }));
  }

  /** Changes a message that is still open. */
  async updateQueued(id: string, data: Partial<AlertDeliveryEntity>): Promise<boolean> {
    const result = await this.repository.update({ id, tenantId: getRequiredTenantId(), status: 'queued' }, data);

    return (result.affected ?? 0) > 0;
  }

  /** Messages whose queue job got lost (e.g. the queue was not reachable). */
  async listStale(before: Date, limit = 200): Promise<AlertDeliveryEntity[]> {
    return await this.repository.find({
      where: { tenantId: getRequiredTenantId(), status: 'queued', createdAt: LessThan(before) },
      order: { createdAt: 'ASC' },
      take: limit,
    });
  }

  async deleteFinishedBefore(before: Date): Promise<void> {
    await this.repository.delete({
      tenantId: getRequiredTenantId(),
      status: Not('queued'),
      createdAt: LessThan(before),
    });
  }
}
