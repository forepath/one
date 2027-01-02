import { randomUUID } from 'node:crypto';

import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, LessThan, Not, Repository } from 'typeorm';

import { NetworkManagerIpsEntity } from '../entities/network-manager-ips.entity';
import type { NetworkIpsConfig, NetworkIpsCounters, NetworkIpsStatus } from '../types/network-ips.types';
import { defaultIpsConfig } from '../utils/ips/ips-config.utils';

@Injectable()
export class NetworkManagerIpsRepository {
  constructor(
    @InjectRepository(NetworkManagerIpsEntity)
    private readonly repository: Repository<NetworkManagerIpsEntity>,
  ) {}

  async findByItemId(itemId: string): Promise<NetworkManagerIpsEntity | null> {
    return await this.repository.findOne({ where: { itemId, tenantId: getRequiredTenantId() } });
  }

  /** The row of the service, created with the defaults (off) when it does not exist yet. */
  async ensure(itemId: string, subscriptionId: string): Promise<NetworkManagerIpsEntity> {
    await this.repository
      .createQueryBuilder()
      .insert()
      .values({ itemId, subscriptionId, tenantId: getRequiredTenantId(), config: defaultIpsConfig() as never })
      .orIgnore()
      .execute();

    return await this.repository.findOneOrFail({ where: { itemId, tenantId: getRequiredTenantId() } });
  }

  /**
   * Starts an install or removal from one of `from`; null when the status is another one or another process was faster.
   * The returned id is needed to go on with the run.
   */
  async beginRun(
    itemId: string,
    from: readonly NetworkIpsStatus[],
    status: 'installing' | 'removing',
  ): Promise<string | null> {
    const runId = randomUUID();
    const now = new Date();
    const result = await this.repository.update(
      { itemId, tenantId: getRequiredTenantId(), status: In([...from]) },
      {
        status,
        statusChangedAt: now,
        error: null,
        runId,
        heartbeatAt: now,
        // Switched on again: an earlier request to remove it is void.
        ...(status === 'installing' ? { removalRequestedAt: null } : {}),
      },
    );

    return (result.affected ?? 0) > 0 ? runId : null;
  }

  /** Sign of life of a run; false when it was taken over (or the row is gone): the process has to stop. */
  async beat(itemId: string, runId: string): Promise<boolean> {
    const result = await this.repository.update(
      { itemId, runId, tenantId: getRequiredTenantId() },
      { heartbeatAt: new Date() },
    );

    return (result.affected ?? 0) > 0;
  }

  /** Remembers that IDS / IPS has to go from the server; false when it is off. */
  async requestRemoval(itemId: string): Promise<boolean> {
    const result = await this.repository.update(
      { itemId, tenantId: getRequiredTenantId(), status: Not('off') },
      { removalRequestedAt: new Date() },
    );

    return (result.affected ?? 0) > 0;
  }

  async listRemovalRequested(): Promise<NetworkManagerIpsEntity[]> {
    return await this.repository.find({
      where: { tenantId: getRequiredTenantId(), removalRequestedAt: Not(IsNull()) },
      order: { removalRequestedAt: 'ASC' },
      take: 100,
    });
  }

  /** Ends the request with the removal (also a failed one). */
  async clearRemoval(itemId: string): Promise<void> {
    await this.repository.update({ itemId, tenantId: getRequiredTenantId() }, { removalRequestedAt: null });
  }

  /** Ends a run; false when it was taken over meanwhile. */
  async finishRun(
    itemId: string,
    runId: string,
    status: 'active' | 'off' | 'failed',
    error: string | null = null,
  ): Promise<boolean> {
    const result = await this.repository.update(
      { itemId, runId, tenantId: getRequiredTenantId() },
      {
        status,
        statusChangedAt: new Date(),
        error: error ? error.slice(0, 300) : null,
        runId: null,
        heartbeatAt: null,
      },
    );

    return (result.affected ?? 0) > 0;
  }

  /** Marks a run without a sign of life since `before` as failed. */
  async expireRun(itemId: string, before: Date, error: string): Promise<boolean> {
    const result = await this.repository.update(
      {
        itemId,
        tenantId: getRequiredTenantId(),
        status: In(['installing', 'removing']),
        heartbeatAt: LessThan(before),
      },
      { status: 'failed', statusChangedAt: new Date(), error: error.slice(0, 300), runId: null, heartbeatAt: null },
    );

    return (result.affected ?? 0) > 0;
  }

  async saveConfig(itemId: string, config: NetworkIpsConfig): Promise<void> {
    await this.repository.update({ itemId, tenantId: getRequiredTenantId() }, { config: config as never });
  }

  async saveCounters(itemId: string, counters: NetworkIpsCounters | null): Promise<void> {
    await this.repository.update({ itemId, tenantId: getRequiredTenantId() }, { counters: counters as never });
  }

  async deleteByItemId(itemId: string): Promise<void> {
    await this.repository.delete({ itemId, tenantId: getRequiredTenantId() });
  }

  async deleteBySubscriptionId(subscriptionId: string): Promise<void> {
    await this.repository.delete({ subscriptionId, tenantId: getRequiredTenantId() });
  }
}
