import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, IsNull, Repository } from 'typeorm';

import { AppStoreWebCleanupEntity } from '../entities/app-store-web-cleanup.entity';

export type WebCleanup = Pick<AppStoreWebCleanupEntity, 'swarmId' | 'installationId' | 'kind'> &
  Partial<Pick<AppStoreWebCleanupEntity, 'subscriptionId' | 'itemId'>>;

/** What still has to be taken away for the applications of the current tenant. */
@Injectable()
export class AppStoreWebCleanupsRepository {
  constructor(
    @InjectRepository(AppStoreWebCleanupEntity)
    private readonly repository: Repository<AppStoreWebCleanupEntity>,
  ) {}

  async find(swarmId: string): Promise<AppStoreWebCleanupEntity[]> {
    return await this.repository.find({
      where: { swarmId, tenantId: getRequiredTenantId() },
      order: { createdAt: 'ASC' },
    });
  }

  /** Applications of swarms whose gateway still has to be taken from the server. */
  async gatewaysOn(itemId: string): Promise<string[]> {
    const rows = await this.repository.find({
      where: { itemId, kind: 'gateway', tenantId: getRequiredTenantId() },
      select: { id: true, installationId: true },
    });

    return rows.map(({ installationId }) => installationId);
  }

  async swarmIds(): Promise<string[]> {
    const rows = await this.repository
      .createQueryBuilder('cleanup')
      .select('DISTINCT cleanup.swarm_id', 'swarmId')
      .where('cleanup.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .getRawMany<{ swarmId: string }>();

    return rows.map(({ swarmId }) => swarmId);
  }

  async add(cleanups: readonly WebCleanup[], manager: EntityManager = this.repository.manager): Promise<void> {
    await addCleanups(manager, cleanups);
  }

  async delete(id: string): Promise<void> {
    await this.repository.delete({ id, tenantId: getRequiredTenantId() });
  }
}

/**
 * Every one once, always as a new row: another process may be about to delete the one it was working on, which would take
 * this one with it.
 */
export async function addCleanups(manager: EntityManager, cleanups: readonly WebCleanup[]): Promise<void> {
  const tenantId = getRequiredTenantId();

  for (const { swarmId, installationId, kind, subscriptionId = null, itemId = null } of cleanups) {
    await manager.delete(AppStoreWebCleanupEntity, {
      tenantId,
      swarmId,
      installationId,
      kind,
      itemId: itemId ?? IsNull(),
    });
    await manager.insert(AppStoreWebCleanupEntity, { tenantId, swarmId, installationId, kind, subscriptionId, itemId });
  }
}
