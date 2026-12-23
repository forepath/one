import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThan, Repository } from 'typeorm';

import { getRequiredTenantId } from '../../../utils/tenant-query.utils';
import { AppStoreOperationEntity } from '../entities/app-store-operation.entity';

/** Operations of the current tenant. */
@Injectable()
export class AppStoreOperationsRepository {
  constructor(
    @InjectRepository(AppStoreOperationEntity)
    private readonly repository: Repository<AppStoreOperationEntity>,
  ) {}

  async create(data: Partial<AppStoreOperationEntity>): Promise<AppStoreOperationEntity> {
    return await this.repository.save(this.repository.create({ ...data, tenantId: getRequiredTenantId() }));
  }

  async findOpenByInstallation(installationId: string): Promise<AppStoreOperationEntity | null> {
    return await this.repository.findOne({
      where: { installationId, status: In(['queued', 'running']) as never, tenantId: getRequiredTenantId() },
      order: { queuedAt: 'ASC' },
    });
  }

  async findQueued(limit: number): Promise<AppStoreOperationEntity[]> {
    return await this.repository.find({
      where: { status: 'queued', tenantId: getRequiredTenantId() },
      order: { queuedAt: 'ASC' },
      take: limit,
    });
  }

  async findRunningByItem(subscriptionItemId: string): Promise<AppStoreOperationEntity | null> {
    return await this.repository.findOne({
      where: { subscriptionItemId, status: 'running', tenantId: getRequiredTenantId() },
    });
  }

  async findRecentByInstallation(installationId: string, limit = 20): Promise<AppStoreOperationEntity[]> {
    return await this.repository.find({
      where: { installationId, tenantId: getRequiredTenantId() },
      order: { queuedAt: 'DESC' },
      take: limit,
    });
  }

  /** Atomically claims a queued operation (false when another process took it). */
  async claim(id: string): Promise<boolean> {
    const result = await this.repository.update(
      { id, status: 'queued', tenantId: getRequiredTenantId() },
      { status: 'running', startedAt: new Date() },
    );

    return (result.affected ?? 0) > 0;
  }

  async finish(
    id: string,
    data: { status: 'succeeded' | 'failed'; error?: string | null; log?: string | null },
  ): Promise<void> {
    await this.repository.update(
      { id, tenantId: getRequiredTenantId() },
      { status: data.status, error: data.error ?? null, log: data.log ?? null, finishedAt: new Date() },
    );
  }

  /** Operations left `running` by a stopped process: failed after the timeout. */
  async failStale(olderThan: Date): Promise<number> {
    const result = await this.repository.update(
      { status: 'running', startedAt: LessThan(olderThan), tenantId: getRequiredTenantId() },
      { status: 'failed', error: 'Interrupted (the worker stopped)', finishedAt: new Date() },
    );

    return result.affected ?? 0;
  }
}
