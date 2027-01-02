/** Tables that only exist in memory. */
import { randomUUID } from 'node:crypto';

import type { ContainerSwarmChangeEntity } from '../entities/container-swarm-change.entity';
import type { ContainerSwarmNodeEntity } from '../entities/container-swarm-node.entity';
import type { ContainerSwarmStackEntity } from '../entities/container-swarm-stack.entity';
import type { ContainerSwarmVolumeEntity } from '../entities/container-swarm-volume.entity';
import type { ContainerSwarmEntity } from '../entities/container-swarm.entity';

import type { World } from './swarm-world.testing';

class Table<T extends { id: string }> {
  constructor(
    private readonly rows: Map<string, T>,
    private readonly defaults: () => Partial<T>,
  ) {}

  readonly create = async (params: Partial<T>): Promise<T> => {
    const row = {
      id: randomUUID(),
      createdAt: new Date(),
      updatedAt: new Date(),
      ...this.defaults(),
      ...params,
    } as unknown as T;

    this.rows.set(row.id, row);

    return { ...row };
  };

  readonly delete = async (id: string): Promise<void> => void this.rows.delete(id);

  find(filter: (row: T) => boolean): T[] {
    return [...this.rows.values()].filter(filter).map((row) => ({ ...row }));
  }

  set(id: string, patch: Partial<T>): void {
    const row = this.rows.get(id);

    if (row) Object.assign(row, { updatedAt: new Date() }, patch);
  }
}

/** The repositories of swarms. */
export class SwarmRows {
  private readonly swarmTable = new Table(
    this.world.swarmRows,
    () =>
      ({
        state: 'planned',
        clusterId: null,
        networksReady: false,
        addressPool: null,
        mtu: null,
        rotateTokens: false,
        dissolveForce: false,
        publishedPorts: [],
        error: null,
        startedAt: null,
        lastCheckedAt: null,
      }) as never,
  );
  private readonly nodeTable = new Table(
    this.world.nodeRows,
    () =>
      ({
        availability: 'active',
        state: 'planned',
        reason: null,
        error: null,
        dockerNodeId: null,
        address: null,
        actualRole: null,
        leader: false,
        taskCount: 0,
        forceRemove: false,
        leavingSince: null,
        joinedAt: null,
      }) as never,
  );
  private readonly stackTable = new Table(
    this.world.stackRows,
    () =>
      ({
        state: 'pending',
        revision: 1,
        error: null,
        lastDeployedAt: null,
        claimed: false,
        publishedPorts: [],
        waitingSince: null,
        stoppedServices: [],
      }) as never,
  );
  private readonly volumeTable = new Table(
    this.world.volumeRows,
    () =>
      ({
        state: 'planned',
        reason: null,
        candidates: [],
        decision: null,
        placedAt: null,
        fromImage: false,
      }) as never,
  );
  private readonly copyTable = new Table(
    this.world.copyRows,
    () =>
      ({
        state: 'creating',
        count: 0,
        used: false,
        held: false,
        restoredAt: null,
        backupAt: null,
        seenAt: null,
      }) as never,
  );
  private lock: Promise<void> = Promise.resolve();
  readonly volumes = {
    create: this.volumeTable.create,
    delete: this.volumeTable.delete,
    listBySwarmId: async (id: string) => this.volumeTable.find((row) => row.swarmId === id),
    findByIdAndSwarmId: async (id: string) => this.volumeTable.find((row) => row.id === id)[0] ?? null,
    patch: async (id: string, patch: object) => this.volumeTable.set(id, patch),
    patchUndecided: async (id: string, patch: object, seen?: ContainerSwarmVolumeEntity) => {
      const row = this.world.volumeRows.get(id);
      const question = (entry: ContainerSwarmVolumeEntity): string =>
        JSON.stringify([entry.state, entry.reason, entry.candidates]);

      if (!row || row.decision || (seen && question(seen) !== question(row))) return false;

      this.volumeTable.set(id, patch);

      return true;
    },
    listCopies: async (ids: string[]) => this.copyTable.find((row) => ids.includes(row.volumeId)),
    createCopy: this.copyTable.create,
    patchCopy: async (id: string, patch: object) => this.copyTable.set(id, patch),
    deleteCopy: this.copyTable.delete,
    patchKept: async (id: string, patch: object) => {
      if (this.world.volumeRows.get(id)?.decision?.action === 'delete') return false;

      this.volumeTable.set(id, patch);

      return true;
    },
    claimDeletion: async (id: string, unused: boolean) => {
      const row = this.world.volumeRows.get(id);
      const { action } = row?.decision ?? {};
      const unborn = unused && !row?.placedAt;

      if (!row || (action && action !== 'delete' && !unborn) || (unused && row.users.length > 0)) return false;

      this.volumeTable.set(id, { decision: { action: 'delete' } });

      return true;
    },
    transaction: async (_swarmId: string, work: (repositories: object) => Promise<unknown>) => {
      const earlier = this.lock;
      let release = (): void => undefined;

      this.lock = new Promise((resolve) => (release = resolve));
      await earlier;

      const before = [this.world.volumeRows, this.world.stackRows].map((rows) =>
        [...rows].map(([id, row]) => [id, { ...row }]),
      );

      try {
        return await work({ volumes: this.volumes, stacks: this.stacks });
      } catch (error: unknown) {
        [this.world.volumeRows, this.world.stackRows].forEach((rows, index) => {
          rows.clear();

          for (const [id, row] of before[index] ?? []) rows.set(id as string, row as never);
        });

        throw error;
      } finally {
        release();
      }
    },
  };
  readonly swarms = {
    create: this.swarmTable.create,
    delete: async (id: string) => {
      await this.swarmTable.delete(id);

      for (const row of [...this.world.nodeRows.values()]) if (row.swarmId === id) this.world.nodeRows.delete(row.id);
    },
    findById: async (id: string) => this.swarmTable.find((row) => row.id === id)[0] ?? null,
    findByIdAndUserId: async (id: string, userId: string) =>
      this.swarmTable.find((row) => row.id === id && row.userId === userId)[0] ?? null,
    listByIds: async (ids: string[]) => this.swarmTable.find((row) => ids.includes(row.id)),
    listByUserId: async (userId: string) => this.swarmTable.find((row) => row.userId === userId),
    findByUserIdAndName: async (userId: string, name: string) =>
      this.swarmTable.find((row) => row.userId === userId && row.name === name)[0] ?? null,
    listAllIds: async () => [...this.world.swarmRows.keys()],
    exists: async () => this.world.swarmRows.size > 0,
    patch: async (id: string, patch: Partial<ContainerSwarmEntity>) => {
      if (patch.state && patch.state !== 'dissolving' && this.world.swarmRows.get(id)?.state === 'dissolving') return;

      this.swarmTable.set(id, patch);
    },
    lease: async (id: string) => this.world.swarmRows.has(id),
    release: async () => undefined,
  };
  readonly nodes = {
    create: this.nodeTable.create,
    delete: this.nodeTable.delete,
    listBySwarmIds: async (ids: string[]) => this.nodeTable.find((row) => ids.includes(row.swarmId)),
    findByIdAndSwarmId: async (id: string) => this.nodeTable.find((row) => row.id === id)[0] ?? null,
    listByItemIds: async (ids: string[]) => this.nodeTable.find((row) => ids.includes(row.itemId)),
    listBySubscriptionId: async (id: string) => this.nodeTable.find((row) => row.subscriptionId === id),
    patch: async (id: string, patch: Partial<ContainerSwarmNodeEntity>) => {
      if (patch.state && patch.state !== 'leaving' && this.world.nodeRows.get(id)?.state === 'leaving') return;

      this.nodeTable.set(id, patch);
    },
  };
  readonly stacks = {
    create: this.stackTable.create,
    delete: this.stackTable.delete,
    listBySwarmId: async (id: string) => this.stackTable.find((row) => row.swarmId === id),
    findByIdAndSwarmId: async (id: string) => this.stackTable.find((row) => row.id === id)[0] ?? null,
    listOwned: async (ids: string[], module: string) =>
      this.stackTable.find((row) => ids.includes(row.swarmId) && row.ownerModule === module),
    countBySwarmIds: async () => new Map(),
    requeue: async (stack: ContainerSwarmStackEntity, files: object = {}) => {
      Object.assign(stack, files, { state: 'pending', error: null, waitingSince: null, revision: stack.revision + 1 });
      this.stackTable.set(stack.id, stack);
    },
    markRemoving: async (stack: ContainerSwarmStackEntity) =>
      this.stackTable.set(stack.id, {
        state: 'removing',
        error: null,
        waitingSince: null,
        revision: stack.revision + 1,
      } as never),
    requeueAll: async () => {
      for (const id of this.world.stackRows.keys())
        this.stackTable.set(id, { state: 'pending', claimed: false } as never);
    },
    setState: async (stack: ContainerSwarmStackEntity, state: string, extra: object = {}) =>
      this.stackTable.set(stack.id, { state, waitingSince: null, ...extra } as never),
    claim: async (stack: ContainerSwarmStackEntity) => {
      stack.claimed = true;
      this.stackTable.set(stack.id, { claimed: true } as never);
    },
    setStopped: async (id: string, stoppedServices: string[]) => this.stackTable.set(id, { stoppedServices } as never),
  };
  readonly changes = {
    create: async (change: ContainerSwarmChangeEntity) => void this.world.changeRows.push(change),
    listRecent: async () => [],
    deleteOlderThan: async () => undefined,
  };

  constructor(private readonly world: World) {}
}

export function swarmRows(world: World): SwarmRows {
  return new SwarmRows(world);
}
