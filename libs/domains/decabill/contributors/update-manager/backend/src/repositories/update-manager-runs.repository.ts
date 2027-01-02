import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { isUniqueConstraintViolation } from '@forepath/shared/backend/util-database';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';

import { UpdateManagerRunEntity } from '../entities/update-manager-run.entity';
import type { UpdateManagerRunInput, UpdateManagerRunResult } from '../types/update-manager-run.types';

@Injectable()
export class UpdateManagerRunsRepository {
  constructor(
    @InjectRepository(UpdateManagerRunEntity)
    private readonly repository: Repository<UpdateManagerRunEntity>,
  ) {}

  /**
   * Stores a new task. `null` if the service already has a running one (partial unique index
   * `uq_billing_update_manager_runs_item_running`).
   */
  async create(input: UpdateManagerRunInput): Promise<UpdateManagerRunEntity | null> {
    try {
      return await this.repository.save(
        this.repository.create({
          ...input,
          tenantId: getRequiredTenantId(),
          status: 'running',
          startedAt: new Date(),
          finishedAt: null,
          exitCode: null,
          logTail: null,
        }),
      );
    } catch (error: unknown) {
      if (isUniqueConstraintViolation(error)) return null;

      throw error;
    }
  }

  async findForItem(itemId: string, runId: string): Promise<UpdateManagerRunEntity | null> {
    return await this.repository.findOne({
      where: { id: runId, subscriptionItemId: itemId, tenantId: getRequiredTenantId() },
    });
  }

  async listForItem(itemId: string, limit: number): Promise<UpdateManagerRunEntity[]> {
    return await this.repository.find({
      where: { subscriptionItemId: itemId, tenantId: getRequiredTenantId() },
      order: { startedAt: 'DESC' },
      take: limit,
    });
  }

  async findRunningForItem(itemId: string): Promise<UpdateManagerRunEntity | null> {
    return await this.repository.findOne({
      where: { subscriptionItemId: itemId, status: 'running', tenantId: getRequiredTenantId() },
      order: { startedAt: 'DESC' },
    });
  }

  /** Running runs of the tenant (collect job). */
  async listRunning(): Promise<UpdateManagerRunEntity[]> {
    return await this.repository.find({
      where: { status: 'running', tenantId: getRequiredTenantId() },
      order: { startedAt: 'ASC' },
    });
  }

  /**
   * Finishes a run that is still running. Returns false when another caller finished it first (webhooks fire once).
   */
  async finishIfRunning(id: string, result: UpdateManagerRunResult & { logTail: string | null }): Promise<boolean> {
    const update = await this.repository
      .createQueryBuilder()
      .update(UpdateManagerRunEntity)
      .set({ status: result.status, exitCode: result.exitCode, logTail: result.logTail, finishedAt: new Date() })
      .where('id = :id', { id })
      .andWhere('status = :running', { running: 'running' })
      .andWhere('tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .execute();

    return (update.affected ?? 0) > 0;
  }

  async deleteFinishedBefore(cutoff: Date): Promise<void> {
    await this.repository.delete({ tenantId: getRequiredTenantId(), status: 'completed', startedAt: LessThan(cutoff) });
    await this.repository.delete({ tenantId: getRequiredTenantId(), status: 'failed', startedAt: LessThan(cutoff) });
  }
}
