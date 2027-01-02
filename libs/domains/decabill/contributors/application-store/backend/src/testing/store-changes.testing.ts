/** Changes of several rows at once, as the database does them. */

import type { AppStoreInstallationEntity } from '../entities/app-store-installation.entity';
import type { AppStoreOperationEntity } from '../entities/app-store-operation.entity';
import type { AppStoreWebEntryEntity } from '../entities/app-store-web-entry.entity';
import type { AppStoreSwarmChangesRepository } from '../repositories/app-store-swarm-changes.repository';
import type { ClaimedNames, SwarmChange, SwarmEntryMove, WebCleanup } from '../types/app-store-swarm-changes.types';
import { onlySettles } from '../utils/swarms/app-store-swarm-operation.utils';
import { hostnamesOf } from '../utils/swarms/app-store-web-names.utils';
import { SwarmChangeConflict } from '../utils/swarms/swarm-change-conflict.utils';

import { table } from './store-table.testing';
import type { StoreWorld } from './store-world.testing';

/** The simple repositories the changes write through. */
interface PlainRows {
  installationRows: {
    create: (row: AppStoreInstallationEntity) => Promise<AppStoreInstallationEntity>;
    delete: (id: string) => Promise<void>;
  };
  operationRows: {
    create: (row: Partial<AppStoreOperationEntity>) => Promise<AppStoreOperationEntity>;
    findOpenByInstallation: (id: string) => Promise<AppStoreOperationEntity | null>;
  };
  cleanupRows: { add: (rows: readonly WebCleanup[]) => Promise<void> };
}

export function storeChanges(
  world: StoreWorld,
  { installationRows, operationRows, cleanupRows }: PlainRows,
): AppStoreSwarmChangesRepository {
  const installationTable = table(world.installationRows, 'id');
  const operationTable = table(world.operationRows, 'id');
  const entryTable = table(world.entryRows, 'swarmId');
  const cleanupTable = table(world.cleanupRows, 'id');
  const claim = (installationId: string, { itemId, fqdns }: ClaimedNames): void => {
    for (const fqdn of fqdns) {
      const owner = world.names.get(`${itemId} ${fqdn}`);
      const local = installationTable.find((row) => row.subscriptionItemId === itemId);

      if ((owner && owner !== installationId) || local.some(({ bindings }) => hostnamesOf(bindings).includes(fqdn))) {
        throw new SwarmChangeConflict('hostname_taken', fqdn);
      }
    }

    for (const fqdn of fqdns) world.names.set(`${itemId} ${fqdn}`, installationId);
  };
  const release = (installationId: string, drop: (itemId: string, fqdn: string) => boolean): void => {
    for (const [key, owner] of world.names) {
      const [itemId = '', fqdn = ''] = key.split(' ');

      if (owner === installationId && drop(itemId, fqdn)) world.names.delete(key);
    }
  };
  /** All or nothing, and one after the other: what the database does with its transactions and unique indexes. */
  let last: Promise<unknown> = Promise.resolve();
  const transaction = async (work: () => Promise<void>): Promise<void> => {
    const before = last;
    const mine = before.catch(() => undefined).then(async () => await single(work));

    last = mine;

    return await mine;
  };
  const single = async (work: () => Promise<void>): Promise<void> => {
    const maps: Array<Map<string, unknown>> = [
      world.installationRows,
      world.operationRows,
      world.entryRows,
      world.cleanupRows,
      world.names,
    ];
    const before = maps.map((map) => [...map]);

    try {
      await work();
    } catch (error) {
      maps.forEach((map, index) => {
        map.clear();

        for (const [key, value] of before[index] ?? []) map.set(key, value);
      });

      throw error;
    }
  };
  const open = async (
    swarmId: string,
    installationId: string,
    operation: object,
    replaces?: string | null,
  ): Promise<void> => {
    if (replaces) {
      const waiting = operationTable.get(replaces);
      const leased = !!waiting?.leasedUntil && waiting.leasedUntil.getTime() > Date.now();

      if (!waiting || !((waiting.status === 'waiting' && !leased) || onlySettles(waiting))) {
        throw new SwarmChangeConflict('busy');
      }

      operationTable.patch(replaces, {
        status: 'failed',
        errorCode: 'replaced',
        planned: null,
        leaseToken: null,
        leasedUntil: null,
      });
    }

    if (await operationRows.findOpenByInstallation(installationId)) throw new SwarmChangeConflict('busy');

    await operationRows.create({
      ...operation,
      swarmId,
      installationId,
      subscriptionItemId: null,
      status: 'queued',
    });
  };

  return {
    begin: async (change: SwarmChange) =>
      await transaction(async () => {
        const { swarmId, installationId, create, patch, operation, replaces, entryGeneration, names } = change;

        if (entryGeneration !== undefined && (entryTable.get(swarmId)?.generation ?? null) !== entryGeneration) {
          throw new SwarmChangeConflict('entry_changed');
        }

        if (create) {
          if (installationTable.find((row) => row.swarmId === swarmId && row.name === create.name).length > 0) {
            throw new SwarmChangeConflict('name_taken');
          }

          await installationRows.create({ ...create, id: installationId, swarmId } as AppStoreInstallationEntity);
        } else if (installationTable.get(installationId)) {
          installationTable.patch(installationId, patch ?? {});
        } else {
          throw new SwarmChangeConflict('busy');
        }

        await open(swarmId, installationId, operation, replaces);

        if (names) claim(installationId, names);
      }),
    moveEntry: async ({ swarmId, generation, entry, apps, cleanups: left }: SwarmEntryMove) =>
      await transaction(async () => {
        if ((entryTable.get(swarmId)?.generation ?? null) !== generation) {
          throw new SwarmChangeConflict('entry_changed');
        }

        const known = new Set(apps.map(({ installationId }) => installationId));

        if (
          installationTable.find(
            (row) =>
              row.swarmId === swarmId &&
              !known.has(row.id) &&
              row.status !== 'removing' &&
              hostnamesOf(row.bindings).length > 0,
          ).length > 0
        ) {
          throw new SwarmChangeConflict('entry_changed');
        }

        entryTable.save({
          leaseToken: null,
          leasedUntil: null,
          ...entryTable.get(swarmId),
          ...entry,
          swarmId,
          generation: (generation ?? 0) + 1,
          state: 'pending',
          problem: null,
          error: null,
          checkedAt: null,
        } as AppStoreWebEntryEntity);

        for (const { installationId, bindings, values, names, restart } of apps) {
          if (restart) {
            const { replaces, ...operation } = restart;

            await open(swarmId, installationId, operation, replaces);
          } else if (await operationRows.findOpenByInstallation(installationId)) {
            throw new SwarmChangeConflict('busy');
          }

          installationTable.patch(installationId, { bindings, ...(values ? { values } : {}) });

          if (names) claim(installationId, names);
        }

        for (const row of cleanupTable.find(
          ({ itemId, kind }) => kind !== 'names' && entry.servers.some((server) => server.itemId === itemId),
        )) {
          world.cleanupRows.delete(row.id);
        }

        await cleanupRows.add(left);
      }),
    keepNames: async (id: string, { itemId, fqdns }: ClaimedNames) =>
      release(id, (item, fqdn) => item === itemId && !fqdns.includes(fqdn)),
    releaseNames: async (swarmId: string, id: string, itemId: string) => {
      const app = installationTable.get(id);
      const used =
        app && app.status !== 'removing' && entryTable.get(swarmId)?.servers.some((row) => row.itemId === itemId)
          ? hostnamesOf(app.bindings)
          : [];

      release(id, (item, fqdn) => item === itemId && !used.includes(fqdn));
    },
    forget: async (id: string, left: readonly WebCleanup[]) => {
      await cleanupRows.add(left);
      await installationRows.delete(id);
      release(id, () => true);
    },
    saveOnServer: async (row: AppStoreInstallationEntity) => {
      const { subscriptionItemId: itemId } = row;
      const had = hostnamesOf(installationTable.get(row.id)?.bindings);
      const local = installationTable.find((other) => other.subscriptionItemId === itemId && other.id !== row.id);
      const taken = hostnamesOf(row.bindings).find(
        (fqdn) =>
          !had.includes(fqdn) &&
          ((world.names.get(`${itemId} ${fqdn}`) ?? row.id) !== row.id ||
            local.some(({ bindings }) => hostnamesOf(bindings).includes(fqdn))),
      );

      if (taken) throw new SwarmChangeConflict('hostname_taken', taken);

      return await installationRows.create(row);
    },
  } as unknown as AppStoreSwarmChangesRepository;
}
