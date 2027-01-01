import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, LessThan, Not, Repository } from 'typeorm';

import { AppStoreInstallationEntity } from '../entities/app-store-installation.entity';
import { AppStoreOperationEntity } from '../entities/app-store-operation.entity';

/** Neither succeeded nor failed. */
const OPEN: AppStoreOperationEntity['status'][] = ['queued', 'waiting', 'running'];

export type AppStoreSwarmOperation = AppStoreOperationEntity & { swarmId: string };

/** Another process works on it now: whatever this one still wanted to do is not its business any more. */
export class LostLeaseError extends Error {
  constructor() {
    super('Another process continues the operation');
  }
}

/** Postgres computes it, so that the clocks of the servers do not matter. */
export const leaseEnd = (seconds: number) => () => `now() + make_interval(secs => ${Math.ceil(seconds)})`;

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
      where: { installationId, status: In(OPEN), tenantId: getRequiredTenantId() },
      order: { queuedAt: 'ASC' },
    });
  }

  /** On servers only. */
  async findQueued(limit: number): Promise<Array<AppStoreOperationEntity & { subscriptionItemId: string }>> {
    return (await this.repository.find({
      where: { status: 'queued', swarmId: IsNull(), tenantId: getRequiredTenantId() },
      order: { queuedAt: 'ASC' },
      take: limit,
    })) as Array<AppStoreOperationEntity & { subscriptionItemId: string }>;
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

  /** Operations of servers left `running` by a stopped process: failed after the timeout. */
  async failStale(olderThan: Date): Promise<number> {
    const result = await this.repository.update(
      { status: 'running', swarmId: IsNull(), startedAt: LessThan(olderThan), tenantId: getRequiredTenantId() },
      { status: 'failed', error: 'Interrupted (the worker stopped)', finishedAt: new Date() },
    );

    return result.affected ?? 0;
  }

  // ---- swarms: an operation is open until it is finished, one process at a time works on it ----

  async findOpenInSwarms(): Promise<AppStoreSwarmOperation[]> {
    return (await this.repository.find({
      where: { status: In(OPEN), swarmId: Not(IsNull()), tenantId: getRequiredTenantId() },
      order: { queuedAt: 'ASC' },
    })) as AppStoreSwarmOperation[];
  }

  async findOpenBySwarm(swarmId: string): Promise<AppStoreSwarmOperation[]> {
    return (await this.repository.find({
      where: { status: In(OPEN), swarmId, tenantId: getRequiredTenantId() },
      order: { queuedAt: 'ASC' },
    })) as AppStoreSwarmOperation[];
  }

  /** The operation as it is now, for this process alone; null: another one has it, or it is finished. */
  async lease(id: string, token: string, seconds: number): Promise<AppStoreSwarmOperation | null> {
    const result = await this.repository
      .createQueryBuilder()
      .update()
      .set({ leaseToken: token, leasedUntil: leaseEnd(seconds) })
      .where('id = :id AND tenant_id = :tenantId', { id, tenantId: getRequiredTenantId() })
      .andWhere({ status: In(OPEN) })
      .andWhere('(leased_until IS NULL OR leased_until < now())')
      .execute();

    return (result.affected ?? 0) > 0
      ? ((await this.repository.findOne({
          where: { id, tenantId: getRequiredTenantId() },
        })) as AppStoreSwarmOperation | null)
      : null;
  }

  /** While a step takes long. */
  async beat(id: string, token: string, seconds: number): Promise<void> {
    await this.repository.update(
      { id, leaseToken: token, tenantId: getRequiredTenantId() },
      { leasedUntil: leaseEnd(seconds) },
    );
  }

  /**
   * Saves how far the operation is and keeps it for longer; finished, it is free. What changes with it in the
   * installation is saved together: a process that stops leaves both or none.
   */
  async saveLeased(
    operation: AppStoreSwarmOperation,
    seconds: number,
    data: Partial<
      Pick<AppStoreOperationEntity, 'status' | 'progress' | 'planned' | 'log' | 'error' | 'errorCode' | 'finishedAt'>
    > = {},
    installation?: Partial<AppStoreInstallationEntity>,
  ): Promise<void> {
    const tenantId = getRequiredTenantId();
    const next = { ...operation, ...data };
    const open = OPEN.includes(next.status);

    await this.repository.manager.transaction(async (manager) => {
      const result = await manager.update(
        AppStoreOperationEntity,
        { id: operation.id, tenantId, leaseToken: operation.leaseToken as string, status: In(OPEN) },
        {
          status: next.status,
          progress: next.progress as never,
          planned: next.planned as never,
          log: next.log,
          error: next.error,
          errorCode: next.errorCode,
          startedAt: next.startedAt,
          finishedAt: next.finishedAt,
          leasedUntil: open ? leaseEnd(seconds) : null,
          ...(open ? {} : { leaseToken: null }),
        },
      );

      if (!result.affected) throw new LostLeaseError();

      if (installation) {
        await manager.update(
          AppStoreInstallationEntity,
          { id: operation.installationId, tenantId },
          installation as never,
        );
      }
    });
    Object.assign(operation, data);
  }

  /** The next step may be taken by any process. */
  async release(operation: AppStoreSwarmOperation, log: string): Promise<void> {
    await this.repository.update(
      { id: operation.id, tenantId: getRequiredTenantId(), leaseToken: operation.leaseToken as string },
      {
        log,
        leaseToken: null,
        leasedUntil: null,
        ...(OPEN.includes(operation.status) ? { status: operation.status } : {}),
      },
    );
  }
}
