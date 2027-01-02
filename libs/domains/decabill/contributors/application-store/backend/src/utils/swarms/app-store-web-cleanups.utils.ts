import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { EntityManager, IsNull } from 'typeorm';

import type { AppStoreInstallationEntity } from '../../entities/app-store-installation.entity';
import { AppStoreWebCleanupEntity } from '../../entities/app-store-web-cleanup.entity';
import type {
  AppStoreSwarmInstallation,
  WebCleanupKind,
  WebEntryServer,
} from '../../types/app-store-installation.types';
import type { WebCleanup } from '../../types/app-store-swarm-changes.types';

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

export const hasWebAddress = ({ bindings }: Pick<AppStoreInstallationEntity, 'bindings'>): boolean =>
  Object.values(bindings.http ?? {}).some(({ enabled }) => enabled);

export function leftover(
  kind: WebCleanupKind,
  { id, swarmId }: Pick<AppStoreSwarmInstallation, 'id' | 'swarmId'>,
  server: WebEntryServer | null = null,
): WebCleanup {
  return {
    kind,
    swarmId,
    installationId: id,
    subscriptionId: server?.subscriptionId ?? null,
    itemId: server?.itemId ?? null,
  };
}
