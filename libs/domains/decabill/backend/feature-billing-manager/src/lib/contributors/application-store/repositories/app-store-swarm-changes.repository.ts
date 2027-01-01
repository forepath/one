import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, IsNull, Not, Repository } from 'typeorm';

import { AppStoreInstallationEntity } from '../entities/app-store-installation.entity';
import { AppStoreOperationEntity } from '../entities/app-store-operation.entity';
import { AppStoreWebCleanupEntity } from '../entities/app-store-web-cleanup.entity';
import { AppStoreWebEntryEntity } from '../entities/app-store-web-entry.entity';
import { AppStoreWebNameEntity } from '../entities/app-store-web-name.entity';

import { addCleanups, type WebCleanup } from './app-store-web-cleanups.repository';

/**
 * `busy`: another change of the application is open. `name_taken`: an installation has the name. `hostname_taken`: an
 * application of the server has the host name. `entry_changed`: the web addresses lead to other servers meanwhile.
 */
export type SwarmChangeConflictReason = 'busy' | 'name_taken' | 'hostname_taken' | 'entry_changed';

/** Somebody else was faster; nothing was saved. */
export class SwarmChangeConflict extends Error {
  constructor(
    readonly reason: SwarmChangeConflictReason,
    readonly fqdn?: string,
  ) {
    super(reason);
  }
}

type NewOperation = Pick<AppStoreOperationEntity, 'kind' | 'params' | 'progress' | 'actorUserId' | 'asAdmin'>;

/** Host names of an application on the server its visitors arrive at. */
export interface ClaimedNames {
  itemId: string;
  fqdns: string[];
}

export interface SwarmChange {
  swarmId: string;
  installationId: string;
  /** A new installation. */
  create?: Partial<AppStoreInstallationEntity>;
  /** What changes in an existing one. */
  patch?: Partial<AppStoreInstallationEntity>;
  operation: NewOperation;
  /** The waiting operation it takes the place of. */
  replaces?: string | null;
  /** Generation of the web entry everything was checked with; null: there was none. Left out: it does not matter. */
  entryGeneration?: number | null;
  names?: ClaimedNames | null;
}

export interface SwarmEntryMove {
  swarmId: string;
  /** Generation that was read; null: there was no entry. */
  generation: number | null;
  entry: Pick<AppStoreWebEntryEntity, 'userId' | 'mode' | 'servers' | 'asAdmin' | 'gatewayKey' | 'follow'>;
  apps: Array<{
    installationId: string;
    bindings: AppStoreInstallationEntity['bindings'];
    /** Secrets an update has generated already. */
    values?: Record<string, string>;
    names: ClaimedNames | null;
    /** Waited and starts again with the new server. */
    restart: (NewOperation & { replaces: string }) | null;
  }>;
  cleanups: WebCleanup[];
}

const CONSTRAINTS: Record<string, SwarmChangeConflictReason> = {
  uq_billing_app_store_operations_open: 'busy',
  uq_billing_app_store_installations_swarm_name: 'name_taken',
  uq_billing_app_store_installations_item_name: 'name_taken',
  PK_billing_app_store_web_entries: 'entry_changed',
};
const OPEN: AppStoreOperationEntity['status'][] = ['queued', 'waiting', 'running'];

/**
 * Requests for applications in swarms, each as one transaction: what is replaced, what changes in the installation, its
 * host names and the new operation are all there or not at all. Two requests at the same time are told apart by unique
 * indexes, not by looking first.
 */
@Injectable()
export class AppStoreSwarmChangesRepository {
  constructor(
    @InjectRepository(AppStoreInstallationEntity)
    private readonly repository: Repository<AppStoreInstallationEntity>,
  ) {}

  async begin(change: SwarmChange): Promise<void> {
    const { swarmId, installationId } = change;
    const tenantId = getRequiredTenantId();

    await this.transaction(async (manager) => {
      if (change.entryGeneration !== undefined) await expectGeneration(manager, swarmId, change.entryGeneration);

      if (change.replaces) await replaceWaiting(manager, change.replaces);

      if (change.create) {
        await manager.insert(AppStoreInstallationEntity, {
          ...change.create,
          id: installationId,
          swarmId,
          tenantId,
        } as never);
      } else {
        const result = await manager.update(AppStoreInstallationEntity, { id: installationId, swarmId, tenantId }, {
          ...change.patch,
          updatedAt: new Date(),
        } as never);

        if (!result.affected) throw new SwarmChangeConflict('busy');
      }

      await manager.insert(AppStoreOperationEntity, operationRow(swarmId, installationId, change.operation) as never);

      if (change.names) await claimNames(manager, installationId, change.names);
    });
  }

  /** Other servers receive the web addresses, with everything that depends on it. */
  async moveEntry({ swarmId, generation, entry, apps, cleanups }: SwarmEntryMove): Promise<void> {
    const tenantId = getRequiredTenantId();
    const fresh = { ...entry, state: 'pending' as const, problem: null, error: null, checkedAt: null };

    await this.transaction(async (manager) => {
      if (generation === null) {
        await manager.insert(AppStoreWebEntryEntity, { ...fresh, swarmId, tenantId, generation: 1 } as never);
      } else {
        const result = await manager.update(AppStoreWebEntryEntity, { swarmId, generation, tenantId }, {
          ...fresh,
          generation: generation + 1,
        } as never);

        if (!result.affected) throw new SwarmChangeConflict('entry_changed');
      }

      // The entry is locked now. Whatever got a web address since the applications were read has one on the former server.
      const known = new Set(apps.map(({ installationId }) => installationId));
      const rows = await manager.find(AppStoreInstallationEntity, { where: { swarmId, tenantId } });
      const open = await manager.find(AppStoreOperationEntity, { where: { swarmId, tenantId, status: In(OPEN) } });

      if (
        rows.some((row) => !known.has(row.id) && row.status !== 'removing' && hostnamesOf(row.bindings).length > 0) ||
        open.some((row) => !known.has(row.installationId) && hostnamesOf(row.progress.bindings).length > 0)
      ) {
        throw new SwarmChangeConflict('entry_changed');
      }

      for (const { installationId, bindings, values, names, restart } of apps) {
        if (restart) await replaceWaiting(manager, restart.replaces);

        // Started after the applications were read: it was prepared for the former server.
        if (
          await manager.exists(AppStoreOperationEntity, {
            where: { installationId, tenantId, swarmId: Not(IsNull()), status: In(OPEN) },
          })
        ) {
          throw new SwarmChangeConflict('busy');
        }

        await manager.update(AppStoreInstallationEntity, { id: installationId, tenantId }, {
          bindings,
          ...(values ? { values } : {}),
        } as never);

        if (names) await claimNames(manager, installationId, names);

        if (restart) {
          const { replaces: _, ...operation } = restart;

          await manager.insert(AppStoreOperationEntity, operationRow(swarmId, installationId, operation) as never);
        }
      }

      // What is in use again must not be taken away.
      for (const { itemId } of entry.servers) {
        await manager.delete(AppStoreWebCleanupEntity, { swarmId, itemId, tenantId, kind: In(['gateway', 'records']) });
      }

      await addCleanups(manager, cleanups);
    });
  }

  /** Only the names it uses stay with the application; all servers it is not on are free again. */
  async keepNames(installationId: string, { itemId, fqdns }: ClaimedNames): Promise<void> {
    const where = { installationId, tenantId: getRequiredTenantId() };

    await this.repository.manager.delete(AppStoreWebNameEntity, {
      ...where,
      itemId,
      ...(fqdns.length > 0 ? { fqdn: Not(In(fqdns)) } : {}),
    });
  }

  /**
   * The application has nothing on the server any more. Visitors may arrive there again since that was decided: the names
   * it uses stay then. The lock on the entry keeps that from changing until they are gone.
   */
  async releaseNames(swarmId: string, installationId: string, itemId: string): Promise<void> {
    const tenantId = getRequiredTenantId();

    await this.transaction(async (manager) => {
      const entry = await lockedEntry(manager, swarmId);

      await lockServer(manager, itemId);

      const used = entry?.servers.some((server) => server.itemId === itemId)
        ? await namesInUse(manager, installationId)
        : [];

      await manager.delete(AppStoreWebNameEntity, {
        installationId,
        itemId,
        tenantId,
        ...(used.length > 0 ? { fqdn: Not(In(used)) } : {}),
      });
    });
  }

  /** The application is gone; what it leaves outside of the swarm is remembered. */
  async forget(installationId: string, cleanups: readonly WebCleanup[]): Promise<void> {
    await this.transaction(async (manager) => {
      await addCleanups(manager, cleanups);
      await manager.delete(AppStoreInstallationEntity, { id: installationId, tenantId: getRequiredTenantId() });
    });
  }

  /**
   * Saves an installation on a server with its host names, unless another application got one of them: on the same
   * server, or in a swarm whose visitors arrive there. A name it has already is never refused.
   */
  async saveOnServer(
    row: Partial<AppStoreInstallationEntity> & { subscriptionItemId: string },
  ): Promise<AppStoreInstallationEntity> {
    return await this.transaction(async (manager) => {
      const { subscriptionItemId: itemId } = row;
      const fqdns = hostnamesOf(row.bindings);

      await lockServer(manager, itemId);

      const local = await manager.find(AppStoreInstallationEntity, { where: { subscriptionItemId: itemId } });
      const had = hostnamesOf(local.find(({ id }) => id === row.id)?.bindings);
      const added = fqdns.filter((fqdn) => !had.includes(fqdn));

      if (added.length > 0) {
        const claimed = await manager.find(AppStoreWebNameEntity, { where: { itemId, fqdn: In(added) } });
        const used = new Set([
          ...claimed.filter(({ installationId }) => installationId !== row.id).map(({ fqdn }) => fqdn),
          ...local.filter(({ id }) => id !== row.id).flatMap(({ bindings }) => hostnamesOf(bindings)),
        ]);
        const taken = added.find((fqdn) => used.has(fqdn));

        if (taken) throw new SwarmChangeConflict('hostname_taken', taken);
      }

      const saved = await manager.save(
        manager.create(AppStoreInstallationEntity, { ...row, tenantId: getRequiredTenantId() } as never),
      );

      await manager.delete(AppStoreWebNameEntity, {
        installationId: saved.id,
        itemId,
        ...(fqdns.length > 0 ? { fqdn: Not(In(fqdns)) } : {}),
      });
      await insertNames(manager, saved.id, { itemId, fqdns });

      return saved;
    });
  }

  private async transaction<T>(work: (manager: EntityManager) => Promise<T>): Promise<T> {
    try {
      return await this.repository.manager.transaction(work);
    } catch (error) {
      const reason = CONSTRAINTS[(error as { driverError?: { constraint?: string } }).driverError?.constraint ?? ''];

      throw reason ? new SwarmChangeConflict(reason) : error;
    }
  }
}

/** Host names the bindings of an installation use. */
export function hostnamesOf(bindings: AppStoreInstallationEntity['bindings'] | undefined): string[] {
  return [
    ...new Set(Object.values(bindings?.http ?? {}).flatMap(({ enabled, fqdn }) => (enabled && fqdn ? [fqdn] : []))),
  ];
}

function operationRow(swarmId: string, installationId: string, operation: NewOperation) {
  return {
    ...operation,
    swarmId,
    installationId,
    subscriptionItemId: null,
    status: 'queued' as const,
    tenantId: getRequiredTenantId(),
  };
}

/** Held until the end of the transaction: the servers cannot change in between. */
async function lockedEntry(manager: EntityManager, swarmId: string): Promise<AppStoreWebEntryEntity | null> {
  return await manager.findOne(AppStoreWebEntryEntity, {
    where: { swarmId, tenantId: getRequiredTenantId() },
    lock: { mode: 'pessimistic_read' },
  });
}

async function expectGeneration(manager: EntityManager, swarmId: string, generation: number | null): Promise<void> {
  const entry = await lockedEntry(manager, swarmId);

  if ((entry?.generation ?? null) !== generation) throw new SwarmChangeConflict('entry_changed');
}

/**
 * Nobody may be working on it, unless it only waits for its containers: see `onlySettles`. A process that looks at them
 * right now notices with its next step that the operation is not its own any more, before it does anything.
 */
async function replaceWaiting(manager: EntityManager, id: string): Promise<void> {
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

/** Host names of an application in a swarm: those it has, those it still answers to, and those of an open change. */
async function namesInUse(manager: EntityManager, installationId: string): Promise<string[]> {
  const tenantId = getRequiredTenantId();
  const row = await manager.findOne(AppStoreInstallationEntity, { where: { id: installationId, tenantId } });

  if (!row || row.status === 'removing') return [];

  const open = await manager.find(AppStoreOperationEntity, { where: { installationId, tenantId, status: In(OPEN) } });

  return [
    ...new Set([
      ...hostnamesOf(row.bindings),
      ...(row.routes ?? []).map(({ fqdn }) => fqdn),
      ...open.flatMap(({ progress }) => hostnamesOf(progress?.bindings)),
    ]),
  ];
}

/** One request per server at a time: names from before the table existed are only in the bindings. */
async function lockServer(manager: EntityManager, itemId: string): Promise<void> {
  await manager.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [`app-store-web-names:${itemId}`]);
}

/** Names somebody else has are left out. */
async function insertNames(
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

async function claimNames(manager: EntityManager, installationId: string, names: ClaimedNames): Promise<void> {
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
