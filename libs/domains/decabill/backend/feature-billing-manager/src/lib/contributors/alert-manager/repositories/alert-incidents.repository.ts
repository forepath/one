import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThan, MoreThan, Not, Repository } from 'typeorm';

import type { AlertIncidentStatus } from '../constants/alert-manager.constants';
import { AlertDeliveryEntity, AlertIncidentEntity } from '../entities/alert-incident.entity';

export interface AlertIncidentFilter {
  userId?: string;
  subscriptionItemId?: string;
  status?: AlertIncidentStatus;
}

/** History of the current tenant. */
@Injectable()
export class AlertIncidentsRepository {
  constructor(
    @InjectRepository(AlertIncidentEntity)
    private readonly repository: Repository<AlertIncidentEntity>,
  ) {}

  async findPage(
    filter: AlertIncidentFilter,
    limit: number,
    offset: number,
  ): Promise<{ items: AlertIncidentEntity[]; total: number }> {
    const where = Object.fromEntries(Object.entries(filter).filter(([, value]) => value !== undefined));
    const [items, total] = await this.repository.findAndCount({
      where: { ...where, tenantId: getRequiredTenantId() },
      order: { startedAt: 'DESC', id: 'DESC' },
      take: limit,
      skip: offset,
    });

    return { items, total };
  }

  async findById(id: string): Promise<AlertIncidentEntity | null> {
    return await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });
  }

  async findFiringByItem(subscriptionItemId: string): Promise<AlertIncidentEntity[]> {
    return await this.repository.find({
      where: { subscriptionItemId, status: 'firing', tenantId: getRequiredTenantId() },
    });
  }

  /** Running alerts of the customer on the given services, newest first. */
  async findFiringOfUser(userId: string, itemIds: readonly string[]): Promise<AlertIncidentEntity[]> {
    return itemIds.length === 0
      ? []
      : await this.repository.find({
          where: { userId, subscriptionItemId: In([...itemIds]), status: 'firing', tenantId: getRequiredTenantId() },
          order: { startedAt: 'DESC' },
        });
  }

  async create(data: Partial<AlertIncidentEntity>): Promise<AlertIncidentEntity> {
    return await this.repository.save(this.repository.create({ ...data, tenantId: getRequiredTenantId() }));
  }

  async update(id: string, data: Partial<AlertIncidentEntity>): Promise<void> {
    await this.repository.update({ id, tenantId: getRequiredTenantId() }, data);
  }

  /** Ends a firing alert; false when it had ended before. */
  async end(id: string, data: Pick<AlertIncidentEntity, 'resolvedAt' | 'endReason'>): Promise<boolean> {
    const result = await this.repository.update(
      { id, status: 'firing', tenantId: getRequiredTenantId() },
      { ...data, status: 'resolved' },
    );

    return (result.affected ?? 0) > 0;
  }

  async deleteResolvedBefore(before: Date): Promise<void> {
    await this.repository.delete({
      tenantId: getRequiredTenantId(),
      status: 'resolved',
      resolvedAt: LessThan(before),
    });
  }
}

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

  async findByIncidents(ids: readonly string[]): Promise<AlertDeliveryEntity[]> {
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
  async findStale(before: Date, limit = 200): Promise<AlertDeliveryEntity[]> {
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
