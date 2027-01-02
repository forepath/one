import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThan, Repository } from 'typeorm';

import { AlertIncidentEntity } from '../entities/alert-incident.entity';
import type { AlertIncidentFilter } from '../types/alert-incidents.types';

/** History of the current tenant. */
@Injectable()
export class AlertIncidentsRepository {
  constructor(
    @InjectRepository(AlertIncidentEntity)
    private readonly repository: Repository<AlertIncidentEntity>,
  ) {}

  async getPage(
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

  async listFiringByItem(subscriptionItemId: string): Promise<AlertIncidentEntity[]> {
    return await this.repository.find({
      where: { subscriptionItemId, status: 'firing', tenantId: getRequiredTenantId() },
    });
  }

  /** Running alerts of the customer on the given services, newest first. */
  async listFiringOfUser(userId: string, itemIds: readonly string[]): Promise<AlertIncidentEntity[]> {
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
