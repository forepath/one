import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { EntityManager } from 'typeorm';

import { AppStoreOperationEntity } from '../../entities/app-store-operation.entity';
import type { NewSwarmOperation, SwarmOperationRow } from '../../types/app-store-swarm-changes.types';

import { lockedEntry } from './app-store-web-names.utils';
import { SwarmChangeConflict } from './swarm-change-conflict.utils';

export function operationRow(swarmId: string, installationId: string, operation: NewSwarmOperation): SwarmOperationRow {
  return {
    ...operation,
    swarmId,
    installationId,
    subscriptionItemId: null,
    status: 'queued',
    tenantId: getRequiredTenantId(),
  };
}

export async function expectGeneration(
  manager: EntityManager,
  swarmId: string,
  generation: number | null,
): Promise<void> {
  const entry = await lockedEntry(manager, swarmId);

  if ((entry?.generation ?? null) !== generation) throw new SwarmChangeConflict('entry_changed');
}

/**
 * Nobody may be working on it, unless it only waits for its containers: see `onlySettles`. A process that looks at them
 * right now notices with its next step that the operation is not its own any more, before it does anything.
 */
export async function replaceWaiting(manager: EntityManager, id: string): Promise<void> {
  const result = await manager
    .createQueryBuilder()
    .update(AppStoreOperationEntity)
    .set({
      status: 'failed',
      errorCode: 'replaced',
      error: 'A newer change replaced this one while it was waiting.',
      planned: null,
      leaseToken: null,
      leasedUntil: null,
      finishedAt: new Date(),
    })
    .where('id = :id AND tenant_id = :tenantId', { id, tenantId: getRequiredTenantId() })
    .andWhere(
      `((status = 'waiting' AND (leased_until IS NULL OR leased_until < now()))
        OR (status IN ('waiting', 'running') AND progress ->> 'phase' = 'settling'))`,
    )
    .execute();

  if (!result.affected) throw new SwarmChangeConflict('busy');
}
