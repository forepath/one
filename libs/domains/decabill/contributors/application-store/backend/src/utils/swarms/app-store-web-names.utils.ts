import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { EntityManager, In, Not } from 'typeorm';

import { OPEN_OPERATION_STATUSES } from '../../constants/app-store-operations.constants';
import { AppStoreInstallationEntity } from '../../entities/app-store-installation.entity';
import { AppStoreOperationEntity } from '../../entities/app-store-operation.entity';
import { AppStoreWebEntryEntity } from '../../entities/app-store-web-entry.entity';
import { AppStoreWebNameEntity } from '../../entities/app-store-web-name.entity';
import type { ClaimedNames } from '../../types/app-store-swarm-changes.types';

import { SwarmChangeConflict } from './swarm-change-conflict.utils';

/** Host names the bindings of an installation use. */
export function hostnamesOf(bindings: AppStoreInstallationEntity['bindings'] | undefined): string[] {
  return [
    ...new Set(Object.values(bindings?.http ?? {}).flatMap(({ enabled, fqdn }) => (enabled && fqdn ? [fqdn] : []))),
  ];
}

/** Held until the end of the transaction: the servers cannot change in between. */
export async function lockedEntry(manager: EntityManager, swarmId: string): Promise<AppStoreWebEntryEntity | null> {
  return await manager.findOne(AppStoreWebEntryEntity, {
    where: { swarmId, tenantId: getRequiredTenantId() },
    lock: { mode: 'pessimistic_read' },
  });
}

/** Host names of an application in a swarm: those it has, those it still answers to, and those of an open change. */
export async function namesInUse(manager: EntityManager, installationId: string): Promise<string[]> {
  const tenantId = getRequiredTenantId();
  const row = await manager.findOne(AppStoreInstallationEntity, { where: { id: installationId, tenantId } });

  if (!row || row.status === 'removing') return [];

  const open = await manager.find(AppStoreOperationEntity, {
    where: { installationId, tenantId, status: In(OPEN_OPERATION_STATUSES) },
  });

  return [
    ...new Set([
      ...hostnamesOf(row.bindings),
      ...(row.routes ?? []).map(({ fqdn }) => fqdn),
      ...open.flatMap(({ progress }) => hostnamesOf(progress?.bindings)),
    ]),
  ];
}

/** One request per server at a time: names from before the table existed are only in the bindings. */
export async function lockServer(manager: EntityManager, itemId: string): Promise<void> {
  await manager.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [`app-store-web-names:${itemId}`]);
}

/** Names somebody else has are left out. */
export async function insertNames(
  manager: EntityManager,
  installationId: string,
  { itemId, fqdns }: ClaimedNames,
): Promise<void> {
  if (fqdns.length === 0) return;

  await manager
    .createQueryBuilder()
    .insert()
    .into(AppStoreWebNameEntity)
    .values(fqdns.map((fqdn) => ({ itemId, fqdn, installationId, tenantId: getRequiredTenantId() })))
    .orIgnore()
    .execute();
}

export async function claimNames(manager: EntityManager, installationId: string, names: ClaimedNames): Promise<void> {
  const { itemId, fqdns } = names;

  if (fqdns.length === 0) return;

  await lockServer(manager, itemId);
  await insertNames(manager, installationId, names);

  const others = await manager.findOne(AppStoreWebNameEntity, {
    where: { itemId, fqdn: In(fqdns), installationId: Not(installationId) },
  });

  if (others) throw new SwarmChangeConflict('hostname_taken', others.fqdn);

  const local = await manager.find(AppStoreInstallationEntity, { where: { subscriptionItemId: itemId } });
  const taken = fqdns.find((fqdn) => local.some(({ bindings }) => hostnamesOf(bindings).includes(fqdn)));

  if (taken) throw new SwarmChangeConflict('hostname_taken', taken);
}
