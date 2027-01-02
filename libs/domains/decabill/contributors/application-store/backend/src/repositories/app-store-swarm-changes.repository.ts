import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, IsNull, Not, Repository } from 'typeorm';

import { OPEN_OPERATION_STATUSES } from '../constants/app-store-operations.constants';
import { AppStoreInstallationEntity } from '../entities/app-store-installation.entity';
import { AppStoreOperationEntity } from '../entities/app-store-operation.entity';
import { AppStoreWebCleanupEntity } from '../entities/app-store-web-cleanup.entity';
import { AppStoreWebEntryEntity } from '../entities/app-store-web-entry.entity';
import { AppStoreWebNameEntity } from '../entities/app-store-web-name.entity';
import type {
  WebCleanup,
  SwarmChangeConflictReason,
  ClaimedNames,
  SwarmChange,
  SwarmEntryMove,
} from '../types/app-store-swarm-changes.types';
import { operationRow, expectGeneration, replaceWaiting } from '../utils/swarms/app-store-swarm-changes.utils';
import { addCleanups } from '../utils/swarms/app-store-web-cleanups.utils';
import {
  hostnamesOf,
  lockedEntry,
  namesInUse,
  lockServer,
  insertNames,
  claimNames,
} from '../utils/swarms/app-store-web-names.utils';
import { SwarmChangeConflict } from '../utils/swarms/swarm-change-conflict.utils';

const CONSTRAINTS: Record<string, SwarmChangeConflictReason> = {
  uq_billing_app_store_operations_open: 'busy',
  uq_billing_app_store_installations_swarm_name: 'name_taken',
  uq_billing_app_store_installations_item_name: 'name_taken',
  PK_billing_app_store_web_entries: 'entry_changed',
};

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
      const open = await manager.find(AppStoreOperationEntity, {
        where: { swarmId, tenantId, status: In(OPEN_OPERATION_STATUSES) },
      });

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
            where: { installationId, tenantId, swarmId: Not(IsNull()), status: In(OPEN_OPERATION_STATUSES) },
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
