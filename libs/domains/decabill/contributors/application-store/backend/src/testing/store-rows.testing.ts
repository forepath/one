/** The repositories of the store over tables in memory. */
import { randomUUID } from 'node:crypto';

import type { AppStoreInstallationEntity } from '../entities/app-store-installation.entity';
import type { AppStoreOperationEntity } from '../entities/app-store-operation.entity';
import type { AppStoreWebCleanupEntity } from '../entities/app-store-web-cleanup.entity';
import type { AppStoreWebEntryEntity } from '../entities/app-store-web-entry.entity';
import type { AppStoreInstallationsRepository } from '../repositories/app-store-installations.repository';
import type { AppStoreOperationsRepository } from '../repositories/app-store-operations.repository';
import type { AppStoreSwarmChangesRepository } from '../repositories/app-store-swarm-changes.repository';
import type { AppStoreWebCleanupsRepository } from '../repositories/app-store-web-cleanups.repository';
import type { AppStoreWebEntriesRepository } from '../repositories/app-store-web-entries.repository';
import type { WebCleanup } from '../types/app-store-swarm-changes.types';
import type { AppStoreSwarmOperation } from '../types/app-store-swarm-operation.types';
import { LostLeaseError } from '../utils/lost-lease-error.utils';

import { storeChanges } from './store-changes.testing';
import { OPEN_STATUSES } from './store-servers.testing';
import { table } from './store-table.testing';
import type { StoreWorld } from './store-world.testing';

/** Only what the services use of them. */
export interface StoreRows {
  installations: AppStoreInstallationsRepository;
  operations: AppStoreOperationsRepository;
  cleanups: AppStoreWebCleanupsRepository;
  entries: AppStoreWebEntriesRepository;
  changes: AppStoreSwarmChangesRepository;
}

export function storeRows(world: StoreWorld): StoreRows {
  const installationTable = table(world.installationRows, 'id');
  const operationTable = table(world.operationRows, 'id');
  const entryTable = table(world.entryRows, 'swarmId');
  const installationRows = {
    listByItem: async (id: string) => installationTable.find((row) => row.subscriptionItemId === id),
    findByItemAndId: async (item: string, id: string) =>
      installationTable.find((row) => row.id === id && row.subscriptionItemId === item)[0] ?? null,
    findByItemAndName: async (item: string, name: string) =>
      installationTable.find((row) => row.name === name && row.subscriptionItemId === item)[0] ?? null,
    listBySwarm: async (id: string) => installationTable.find((row) => row.swarmId === id),
    listBySwarms: async (ids: string[]) => installationTable.find((row) => ids.includes(row.swarmId ?? '')),
    listInSwarms: async () => installationTable.find((row) => !!row.swarmId),
    findById: async (id: string) => installationTable.get(id),
    listByUser: async (id: string) => installationTable.find((row) => row.userId === id),
    countByItem: async (id: string) => installationTable.find((row) => row.subscriptionItemId === id).length,
    create: async (row: Partial<AppStoreInstallationEntity>) =>
      installationTable.save({
        webServer: null,
        statusCode: null,
        statusMessage: null,
        lastDeployedAt: null,
        previousVersion: null,
        swarmId: null,
        gateways: {},
        webError: null,
        routes: [],
        status: 'queued',
        updatedAt: new Date(),
        runningCount: 0,
        containerCount: 0,
        composeYaml: null,
        envFile: null,
        createdAt: new Date(),
        ...row,
        id: row.id ?? randomUUID(),
      } as AppStoreInstallationEntity),
    save: async (row: AppStoreInstallationEntity) => installationTable.save(row),
    updateStatus: async (id: string, data: object) => installationTable.patch(id, data),
    delete: async (id: string) => {
      world.installationRows.delete(id);

      for (const row of [...world.operationRows.values()]) {
        if (row.installationId === id) world.operationRows.delete(row.id);
      }
    },
  };
  const operationRows = {
    create: async (row: Partial<AppStoreOperationEntity>) =>
      operationTable.save({
        queuedAt: new Date(),
        startedAt: null,
        log: null,
        error: null,
        errorCode: null,
        planned: null,
        progress: {},
        leaseToken: null,
        leasedUntil: null,
        ...row,
        id: randomUUID(),
      } as AppStoreOperationEntity),
    findOpenByInstallation: async (id: string) =>
      operationTable.find((row) => row.installationId === id && OPEN_STATUSES.includes(row.status))[0] ?? null,
    listRecentByInstallation: async (id: string) => operationTable.find((row) => row.installationId === id).reverse(),
    findRunningByItem: async (id: string) =>
      operationTable.find((row) => row.subscriptionItemId === id && row.status === 'running')[0] ?? null,
    finish: async (id: string, data: object) => operationTable.patch(id, data),
    listOpenInSwarms: async () => operationTable.find((row) => !!row.swarmId && OPEN_STATUSES.includes(row.status)),
    lease: async (id: string, token: string, seconds: number) => {
      const row = operationTable.get(id);

      if (!row || !OPEN_STATUSES.includes(row.status) || (row.leasedUntil && row.leasedUntil.getTime() > Date.now()))
        return null;

      operationTable.patch(id, { leaseToken: token, leasedUntil: new Date(Date.now() + seconds * 1000) });

      // An encrypted column without a value is read as an empty object.
      return { ...operationTable.get(id), planned: row.planned ?? {} };
    },
    beat: async () => undefined,
    saveLeased: async (
      row: AppStoreSwarmOperation,
      seconds: number,
      data: Partial<AppStoreOperationEntity> = {},
      installation?: object,
    ) => {
      const saved = operationTable.get(row.id);

      if (!saved || saved.leaseToken !== row.leaseToken || !OPEN_STATUSES.includes(saved.status))
        throw new LostLeaseError();

      const open = OPEN_STATUSES.includes(data.status ?? row.status);

      operationTable.save({
        ...row,
        ...data,
        leaseToken: open ? row.leaseToken : null,
        leasedUntil: open ? new Date(Date.now() + seconds * 1000) : null,
      } as AppStoreOperationEntity);

      if (installation) installationTable.patch(row.installationId, installation);

      Object.assign(row, data);
    },
    release: async (row: AppStoreSwarmOperation, log: string) => {
      const saved = operationTable.get(row.id);

      if (saved && saved.leaseToken === row.leaseToken) {
        operationTable.patch(row.id, { log, status: row.status, leaseToken: null, leasedUntil: null });
      }
    },
  };
  const cleanupTable = table(world.cleanupRows, 'id');
  const cleanupRows = {
    listBySwarm: async (swarmId: string) => cleanupTable.find((row) => row.swarmId === swarmId),
    swarmIds: async () => [...new Set(cleanupTable.find(() => true).map(({ swarmId }) => swarmId))],
    add: async (rows: readonly WebCleanup[]) => {
      const key = ({ swarmId, installationId, kind, itemId }: WebCleanup): string =>
        [swarmId, installationId, kind, itemId ?? null].join();

      for (const row of rows) {
        for (const { id } of cleanupTable.find((known) => key(known) === key(row))) world.cleanupRows.delete(id);

        cleanupTable.save({ subscriptionId: null, itemId: null, ...row, id: randomUUID() } as AppStoreWebCleanupEntity);
      }
    },
    delete: async (id: string) => void world.cleanupRows.delete(id),
  };
  const entryRows = {
    find: async (id: string) => entryTable.get(id),
    listBySwarmIds: async (ids: string[]) => entryTable.find((row) => ids.includes(row.swarmId)),
    listAll: async () => entryTable.find(() => true),
    listByServer: async (id: string) => entryTable.find((row) => row.servers.some(({ itemId }) => itemId === id)),
    patch: async ({ swarmId, generation }: AppStoreWebEntryEntity, data: object) => {
      if (entryTable.get(swarmId)?.generation !== generation) return false;

      entryTable.patch(swarmId, data);

      return true;
    },
    dropServers: async (id: string) =>
      entryTable.patch(id, { servers: [], follow: [], generation: (entryTable.get(id)?.generation ?? 0) + 1 }),
    renew: async ({ swarmId, generation }: AppStoreWebEntryEntity, token: string) => {
      const row = entryTable.get(swarmId);

      return row?.generation === generation && row.leaseToken === token;
    },
    lease: async (id: string, token: string, seconds: number) => {
      const row = entryTable.get(id);

      if (!row || (row.leasedUntil && row.leasedUntil.getTime() > Date.now())) return false;

      entryTable.patch(id, { leaseToken: token, leasedUntil: new Date(Date.now() + seconds * 1000) });

      return true;
    },
    beat: async () => undefined,
    release: async (id: string, token: string) => {
      if (entryTable.get(id)?.leaseToken === token) entryTable.patch(id, { leaseToken: null, leasedUntil: null });
    },
    delete: async (id: string) => void world.entryRows.delete(id),
  };

  return {
    installations: installationRows,
    operations: operationRows,
    cleanups: cleanupRows,
    entries: entryRows,
    changes: storeChanges(world, { installationRows, operationRows, cleanupRows }),
  } as unknown as StoreRows;
}
