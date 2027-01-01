import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, QueryFailedError, Repository } from 'typeorm';

import { UpdateManagerRunEntity } from '../entities/update-manager-run.entity';

/** Name of the partial unique index allowing one running task per service. */
export const UPDATE_MANAGER_RUNNING_INDEX = 'uq_billing_update_manager_runs_item_running';

/** Thrown when another task of the service is already running (unique violation of the running index). */
export class UpdateManagerTaskRunningError extends Error {
  constructor() {
    super('Another update task is running on this service');
    this.name = 'UpdateManagerTaskRunningError';
  }
}

@Injectable()
export class UpdateManagerRunsRepository {
  constructor(
    @InjectRepository(UpdateManagerRunEntity)
    private readonly repository: Repository<UpdateManagerRunEntity>,
  ) {}

  async create(
    input: Pick<
      UpdateManagerRunEntity,
      'subscriptionId' | 'subscriptionItemId' | 'action' | 'manager' | 'packages' | 'option' | 'actorUserId' | 'asAdmin'
    > & { status?: string },
  ): Promise<UpdateManagerRunEntity> {
    try {
      return await this.repository.save(
        this.repository.create({
          ...input,
          tenantId: getRequiredTenantId(),
          status: input.status ?? 'running',
          startedAt: new Date(),
          finishedAt: null,
          exitCode: null,
          logTail: null,
        }),
      );
    } catch (error) {
      if (isRunningIndexViolation(error)) {
        throw new UpdateManagerTaskRunningError();
      }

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
  async findRunning(): Promise<UpdateManagerRunEntity[]> {
    return await this.repository.find({
      where: { status: 'running', tenantId: getRequiredTenantId() },
      order: { startedAt: 'ASC' },
    });
  }

  /**
   * Finishes a run that is still running. Returns false when another caller finished it first (webhooks fire once).
   */
  async finishIfRunning(
    id: string,
    result: { status: 'completed' | 'failed'; exitCode: number | null; logTail: string | null },
  ): Promise<boolean> {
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

function isRunningIndexViolation(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) return false;

  const driverError = (error as QueryFailedError & { driverError?: { code?: string; constraint?: string } })
    .driverError;

  return driverError?.code === '23505' && driverError.constraint === UPDATE_MANAGER_RUNNING_INDEX;
}
