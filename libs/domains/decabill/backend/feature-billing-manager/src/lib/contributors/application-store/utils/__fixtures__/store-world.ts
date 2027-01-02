/** Applications in swarms over tables, servers and a swarm that only exist in memory. */
import { createHash, randomUUID } from 'node:crypto';

import {
  type ContainerProjectOwner,
  type OwnedStackInfo,
  type OwnedStackInput,
  type SwarmInfo,
  type SwarmServiceRuntime,
} from '@decabill/container-manager-api';
import {
  lintTemplateVersion,
  parseManifest,
  parseYamlDocument,
  webGatewayProject,
} from '@forepath/decabill/shared/util-app-store';
import { NotFoundException } from '@nestjs/common';

import { PortClaimsService } from '../../../../contributor-host/port-claims.service';
import type { AppStoreInstallationEntity } from '../../entities/app-store-installation.entity';
import type { AppStoreOperationEntity } from '../../entities/app-store-operation.entity';
import type { AppStoreWebCleanupEntity } from '../../entities/app-store-web-cleanup.entity';
import type { AppStoreWebEntryEntity } from '../../entities/app-store-web-entry.entity';
import { type AppStoreSwarmOperation, LostLeaseError } from '../../repositories/app-store-operations.repository';
import {
  type ClaimedNames,
  hostnamesOf,
  type SwarmChange,
  SwarmChangeConflict,
  type SwarmEntryMove,
} from '../../repositories/app-store-swarm-changes.repository';
import type { WebCleanup } from '../../repositories/app-store-web-cleanups.repository';
import { AppStoreAccessService } from '../../services/app-store-access.service';
import { AppStoreEventsService } from '../../services/app-store-events.service';
import { AppStoreInstallationsService } from '../../services/app-store-installations.service';
import { AppStoreOperationsService } from '../../services/app-store-operations.service';
import { AppStorePlannerService } from '../../services/app-store-planner.service';
import { AppStoreSwarmAccessService } from '../../services/app-store-swarm-access.service';
import { AppStoreSwarmInstallationsService } from '../../services/app-store-swarm-installations.service';
import { AppStoreSwarmOperationsService } from '../../services/app-store-swarm-operations.service';
import { AppStoreWebEntryService } from '../../services/app-store-web-entry.service';
import { gatewayStatesScript } from '../app-store-swarm-gateway.utils';
import { onlySettles } from '../app-store-swarm-operation.utils';

export const USER = 'user-1';
export const SWARM = '00000000-0000-4000-8000-00000000000a';
export const REPOSITORY = '00000000-0000-4000-8000-00000000000b';
export const customer = { userId: USER, actorUserId: USER };

const OPEN = ['queued', 'waiting', 'running'];

export interface Server {
  item: {
    id: string;
    subscriptionId: string;
    hostname: string;
    dnsZoneId: null;
    displayName: string | null;
    provisioningStatus: string;
    providerReference: string | null;
    suspendedAt: Date | null;
    serverInfoSnapshot: { publicIp: string };
    configSnapshot: { osImage: string };
    subscription: { id: string; userId: string; status: string; number: string };
  };
  modules: string[];
  reachable: boolean;
  projects: Map<string, { composeYaml: string; owner: string; state: string; deploys: number; foreign?: boolean }>;
}

interface FakeStack extends OwnedStackInfo {
  name: string;
  owner: string;
  composeYaml: string;
  env: string;
}

/** What the store asks the Containers add-on for, without Docker. */
export class FakeSwarms {
  infos = new Map<string, SwarmInfo>();
  stacks = new Map<string, FakeStack>();
  /** Stacks stay on their way while it is set. */
  hold = false;
  /** Every deploy ends like this. */
  next: Partial<Pick<FakeStack, 'state' | 'error' | 'openVolumes' | 'uncheckedServers'>> = {};
  /** Images whose containers never get ready. */
  broken: string[] = [];
  /** Images whose containers end with an error soon after every start. */
  exiting: string[] = [];
  /** Applications or services that do not run, for example because their server is off. */
  down: string[] = [];
  answers = true;
  /** Containers get new ids with every look. */
  crashing = false;
  questions: Array<{ key: string; question: object | null }> = [];
  volumes: string[] = [];
  deleted: string[] = [];
  deleteError: Error | null = null;
  commands: string[] = [];
  commandCode = 0;
  restarted = 0;
  removals = 0;
  /** Networks that exist, and those something else still uses. */
  networks = new Set<string>();
  busyNetworks = new Set<string>();
  private looks = 0;

  async getSwarm(swarmId: string, actor: { userId?: string; asAdmin?: boolean }): Promise<SwarmInfo> {
    const info = this.infos.get(swarmId);

    if (!info || (!actor.asAdmin && info.userId !== actor.userId)) throw new NotFoundException('Swarm not found');

    return info;
  }

  async listByUser(userId: string): Promise<SwarmInfo[]> {
    return [...this.infos.values()].filter((info) => info.userId === userId);
  }

  async listByIds(ids: readonly string[]): Promise<SwarmInfo[]> {
    return [...this.infos.values()].filter(({ id }) => ids.includes(id));
  }

  async previewOwned(_swarm: string, _owner: ContainerProjectOwner, input: OwnedStackInput) {
    const answered = new Set((input.volumes ?? []).map(({ key }) => key));

    return this.questions.map(({ key, question }) => ({ key, question: answered.has(key) ? null : question }));
  }

  hashFiles(composeYaml: string, env: string | null | undefined): string {
    return createHash('sha256')
      .update(JSON.stringify([composeYaml, env ?? '']))
      .digest('hex');
  }

  async deployOwned(swarmId: string, owner: ContainerProjectOwner, input: OwnedStackInput): Promise<OwnedStackInfo> {
    const stack: FakeStack = {
      id: this.stacks.get(owner.ref)?.id ?? randomUUID(),
      state: this.hold ? 'pending' : 'deployed',
      error: null,
      openVolumes: 0,
      uncheckedServers: [],
      ...this.next,
      revision: (this.stacks.get(owner.ref)?.revision ?? 0) + 1,
      name: input.name,
      owner: owner.ref,
      composeYaml: input.composeYaml,
      env: input.env,
      contentHash: this.hashFiles(input.composeYaml, input.env),
    };

    for (const [network] of input.composeYaml.matchAll(/decabill-swarm-web-[0-9a-f]{32}/g)) this.networks.add(network);

    if (!this.infos.get(swarmId)?.started) stack.state = 'pending';

    this.stacks.set(owner.ref, stack);

    return { ...stack };
  }

  async restartOwned(): Promise<void> {
    this.restarted += 1;
  }

  async listOwnedVolumes(): Promise<string[]> {
    return this.stacks.size > 0 ? [...this.volumes] : [];
  }

  async removeOwned(_swarm: string, owner: ContainerProjectOwner): Promise<void> {
    this.removals += 1;

    if (!this.hold) this.stacks.delete(owner.ref);
  }

  async removeNetwork(_swarm: string, network: string): Promise<boolean> {
    if (
      this.busyNetworks.has(network) ||
      [...this.stacks.values()].some((s) => s.state !== 'failed' && s.composeYaml.includes(network))
    ) {
      return false;
    }

    this.networks.delete(network);

    return true;
  }

  async findOwnedStack(_swarm: string, owner: ContainerProjectOwner): Promise<OwnedStackInfo | null> {
    const stack = this.stacks.get(owner.ref);

    return stack ? { ...stack } : null;
  }

  async listOwnedStacks(): Promise<Map<string, OwnedStackInfo>> {
    return new Map(this.stacks);
  }

  async deleteReleasedVolume(_swarm: string, id: string): Promise<void> {
    if (this.deleteError) throw this.deleteError;

    this.deleted.push(id);
  }

  /** What Docker says about the server with the containers; null: it answers. */
  away: 'down' | 'unknown' | null = null;

  async findRuntime(): Promise<Map<string, SwarmServiceRuntime[]> | null> {
    if (!this.answers) return null;

    this.looks += 1;

    return new Map(
      [...this.stacks.values()].map((stack) => [
        stack.name,
        Object.entries(servicesOf(stack.composeYaml)).map(([service, { image }]) => {
          const exits = this.exiting.includes(image);
          const up = !exits && !this.broken.includes(image) && !this.down.includes(stack.name);

          return {
            service,
            running: up && !this.away ? 1 : 0,
            lost: { down: 0, unknown: 0, ...(up && this.away ? { [this.away]: 1 } : {}) },
            wanted: 1,
            completed: null,
            updating: false,
            tasks: up ? [`${stack.revision}-${service}${this.crashing ? `-${this.looks}` : ''}`] : [],
            error: up ? null : 'task: non-zero exit (1)',
            failures: exits ? [`${stack.revision}-${service}-${this.looks}`] : [],
            unsteady: false,
          };
        }),
      ]),
    );
  }

  async execInService(_swarm: string, stack: string, service: string, command: readonly string[]) {
    this.commands.push(`${stack}_${service}: ${command.join(' ')}`);

    return { code: this.commandCode, stdout: '', stderr: this.commandCode ? 'broken' : '' };
  }
}

export function servicesOf(composeYaml: string): Record<string, { image: string }> {
  return (
    (parseYamlDocument(composeYaml, 'compose.yaml', 1 << 20) as { services?: Record<string, { image: string }> })
      .services ?? {}
  );
}

/** The gateway of an installation on a server. */
export const gatewayOf = (server: Server, installationId = '') =>
  installationId ? server.projects.get(webGatewayProject(installationId)) : undefined;

/** Rows are copied in and out, like those of a database. */
function table<T extends object>(rows: Map<string, T>, key: keyof T & string) {
  const copy = (row: T): T => structuredClone(row);

  return {
    find: (match: (row: T) => boolean) => [...rows.values()].filter(match).map(copy),
    get: (id: string) => (rows.has(id) ? copy(rows.get(id) as T) : null),
    save: (row: T) => {
      rows.set(row[key] as string, copy(row));

      return row;
    },
    patch: (id: string, data: object) => {
      const row = rows.get(id);

      if (row) rows.set(id, copy({ ...row, ...data }));
    },
  };
}

export class StoreWorld {
  servers: Server[] = [];
  swarms = new FakeSwarms();
  installationRows = new Map<string, AppStoreInstallationEntity>();
  operationRows = new Map<string, AppStoreOperationEntity>();
  entryRows = new Map<string, AppStoreWebEntryEntity>();
  cleanupRows = new Map<string, AppStoreWebCleanupEntity>();
  /** Host name on a server, and the installation that has it. */
  names = new Map<string, string>();
  /** The DNS provider refuses everything. */
  dnsBroken = false;
  templates = new Map<string, Record<string, unknown>>();
  leases: Array<Record<string, unknown> & { id: string; itemId: string; ref: string; hostname: string }> = [];
  records: Array<{ subscriptionId: string; ownerRef: string; name: string; content: string }> = [];
  grants: Record<string, Array<{ id: string; root: string; writable: boolean }>> = {};
  events: Array<{ type: string; data: Record<string, unknown> }> = [];
  mails: Array<Record<string, unknown>> = [];
  /** Keys of notifications that are no current problem any more. */
  resolved: string[] = [];

  /** Everything the store asked for: rows, servers, the swarm, DNS. */
  calls = 0;
  /** The process is killed at this call, before or after it did its work. */
  killAt: { call: number; done: boolean } | null = null;
  dead = false;

  /** A process that was killed does nothing any more, not even in its error handling. */
  guarded<T extends object>(target: T): T {
    return new Proxy(target, {
      get: (object, key) => {
        const value = Reflect.get(object, key) as unknown;

        // Only says how the work runs.
        if (typeof value !== 'function' || key === 'inBackground') return value;

        return async (...args: unknown[]) => {
          if (this.dead) throw new Error('killed');

          this.calls += 1;

          if (this.calls !== this.killAt?.call) return await value.apply(object, args);

          if (this.killAt.done) await value.apply(object, args);

          this.dead = true;
          throw new Error('killed');
        };
      },
    });
  }

  server(name: string, modules = ['application-store', 'container-manager']): Server {
    const id = randomUUID();
    const subscriptionId = randomUUID();
    const server: Server = {
      item: {
        id,
        subscriptionId,
        hostname: name,
        dnsZoneId: null,
        displayName: null,
        provisioningStatus: 'active',
        providerReference: '1',
        suspendedAt: null,
        serverInfoSnapshot: { publicIp: `203.0.113.${this.servers.length + 1}` },
        configSnapshot: { osImage: 'ubuntu-24.04' },
        subscription: { id: subscriptionId, userId: USER, status: 'active', number: `SUB-${this.servers.length + 1}` },
      },
      modules,
      reachable: true,
      projects: new Map(),
    };

    this.servers.push(server);

    return server;
  }

  swarm(servers: readonly Server[], extra: Partial<SwarmInfo> = {}): SwarmInfo {
    const info: SwarmInfo = {
      id: SWARM,
      userId: USER,
      name: 'shop',
      state: 'active',
      started: true,
      sharedNetwork: 'decabill',
      nodes: servers.map(({ item }) => ({
        subscriptionId: item.subscriptionId,
        itemId: item.id,
        name: item.hostname,
        availability: 'active',
        state: 'ready',
        joined: true,
      })),
      ...extra,
    };

    this.swarms.infos.set(info.id, info);

    return info;
  }

  template(
    manifestYaml: string,
    composeYaml: string,
    composeSwarmYaml: string | null = null,
    role: 'app' | 'ingress' = 'app',
  ): void {
    const manifest = parseManifest(manifestYaml);
    const problems = lintTemplateVersion(composeYaml, manifest, {
      trusted: true,
      license: 'MIT',
      role,
      ...(composeSwarmYaml ? { composeSwarmYaml } : {}),
    } as never).filter(({ severity }) => severity === 'error');

    if (problems.length > 0) throw new Error(JSON.stringify(problems));

    this.templates.set(`${manifest.name}@${manifest.version}`, {
      repositoryId: REPOSITORY,
      app: manifest.name,
      version: manifest.version,
      installable: true,
      manifest,
      composeYaml,
      composeSwarmYaml,
      role,
    });
  }
}

/**
 * The services of the store; the lab brings a Containers add-on that runs on real servers, or repositories with a
 * database.
 */
export function setupStore(
  world: StoreWorld,
  real: {
    containers?: { hosts: object; projects: object; swarms: object };
    rows?: Partial<Record<'installations' | 'operations' | 'changes' | 'cleanups' | 'entries', object>>;
  } = {},
) {
  const installationTable = table(world.installationRows, 'id');
  const operationTable = table(world.operationRows, 'id');
  const entryTable = table(world.entryRows, 'swarmId');
  const items = world.servers;
  const withSubscription = (ids: readonly string[]) =>
    items.filter(({ item }) => ids.includes(item.id)).map(({ item }) => item);
  const installationRows = {
    findByItem: async (id: string) => installationTable.find((row) => row.subscriptionItemId === id),
    findByItemAndId: async (item: string, id: string) =>
      installationTable.find((row) => row.id === id && row.subscriptionItemId === item)[0] ?? null,
    findByItemAndName: async (item: string, name: string) =>
      installationTable.find((row) => row.name === name && row.subscriptionItemId === item)[0] ?? null,
    findBySwarm: async (id: string) => installationTable.find((row) => row.swarmId === id),
    findBySwarms: async (ids: string[]) => installationTable.find((row) => ids.includes(row.swarmId ?? '')),
    findAllInSwarms: async () => installationTable.find((row) => !!row.swarmId),
    findById: async (id: string) => installationTable.get(id),
    findByUser: async (id: string) => installationTable.find((row) => row.userId === id),
    countByItem: async (id: string) => installationTable.find((row) => row.subscriptionItemId === id).length,
    create: async (row: AppStoreInstallationEntity) =>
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
      operationTable.find((row) => row.installationId === id && OPEN.includes(row.status))[0] ?? null,
    findRecentByInstallation: async (id: string) => operationTable.find((row) => row.installationId === id).reverse(),
    findRunningByItem: async (id: string) =>
      operationTable.find((row) => row.subscriptionItemId === id && row.status === 'running')[0] ?? null,
    finish: async (id: string, data: object) => operationTable.patch(id, data),
    findOpenInSwarms: async () => operationTable.find((row) => !!row.swarmId && OPEN.includes(row.status)),
    lease: async (id: string, token: string, seconds: number) => {
      const row = operationTable.get(id);

      if (!row || !OPEN.includes(row.status) || (row.leasedUntil && row.leasedUntil.getTime() > Date.now()))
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

      if (!saved || saved.leaseToken !== row.leaseToken || !OPEN.includes(saved.status)) throw new LostLeaseError();

      const open = OPEN.includes(data.status ?? row.status);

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
    find: async (swarmId: string) => cleanupTable.find((row) => row.swarmId === swarmId),
    swarmIds: async () => [...new Set(cleanupTable.find(() => true).map(({ swarmId }) => swarmId))],
    add: async (rows: readonly WebCleanup[]) => {
      const key = ({ swarmId, installationId, kind, itemId }: WebCleanup) =>
        [swarmId, installationId, kind, itemId ?? null].join();

      for (const row of rows) {
        for (const { id } of cleanupTable.find((known) => key(known) === key(row))) world.cleanupRows.delete(id);

        cleanupTable.save({ subscriptionId: null, itemId: null, ...row, id: randomUUID() } as AppStoreWebCleanupEntity);
      }
    },
    delete: async (id: string) => void world.cleanupRows.delete(id),
  };
  const claim = (installationId: string, { itemId, fqdns }: ClaimedNames) => {
    for (const fqdn of fqdns) {
      const owner = world.names.get(`${itemId} ${fqdn}`);
      const local = installationTable.find((row) => row.subscriptionItemId === itemId);

      if ((owner && owner !== installationId) || local.some(({ bindings }) => hostnamesOf(bindings).includes(fqdn))) {
        throw new SwarmChangeConflict('hostname_taken', fqdn);
      }
    }

    for (const fqdn of fqdns) world.names.set(`${itemId} ${fqdn}`, installationId);
  };
  const release = (installationId: string, drop: (itemId: string, fqdn: string) => boolean) => {
    for (const [key, owner] of world.names) {
      const [itemId = '', fqdn = ''] = key.split(' ');

      if (owner === installationId && drop(itemId, fqdn)) world.names.delete(key);
    }
  };
  /** All or nothing, and one after the other: what the database does with its transactions and unique indexes. */
  let last: Promise<unknown> = Promise.resolve();
  const transaction = async (work: () => Promise<void>) => {
    const before = last;
    const mine = before.catch(() => undefined).then(async () => await single(work));

    last = mine;

    return await mine;
  };
  const single = async (work: () => Promise<void>) => {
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
  const open = async (swarmId: string, installationId: string, operation: object, replaces?: string | null) => {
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
  const changeRows = {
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
  };
  const entryRows = {
    find: async (id: string) => entryTable.get(id),
    findBySwarmIds: async (ids: string[]) => entryTable.find((row) => ids.includes(row.swarmId)),
    findAll: async () => entryTable.find(() => true),
    findByServer: async (id: string) => entryTable.find((row) => row.servers.some(({ itemId }) => itemId === id)),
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
  const installations = (real.rows?.installations ?? installationRows) as typeof installationRows;
  const operations = (real.rows?.operations ?? operationRows) as typeof operationRows;
  const cleanups = (real.rows?.cleanups ?? cleanupRows) as typeof cleanupRows;
  const changes = (real.rows?.changes ?? changeRows) as typeof changeRows;
  const entries = (real.rows?.entries ?? entryRows) as typeof entryRows;
  const itemsRepository = {
    findByIdsWithSubscription: async (ids: readonly string[]) => withSubscription(ids),
    findByIdAndSubscriptionId: async (id: string) => withSubscription([id])[0] ?? null,
    findLiveProvisionedWithActiveModule: async () => [],
  };
  const access = new AppStoreAccessService(
    {
      findByIdOrThrow: async (id: string) => {
        const server = items.find(({ item }) => item.subscriptionId === id);

        if (!server) throw new NotFoundException();

        return server.item.subscription;
      },
    } as never,
    itemsRepository as never,
    {
      findActiveBySubscriptionId: async (id: string) =>
        (items.find(({ item }) => item.subscriptionId === id)?.modules ?? []).map((moduleKey) => ({
          status: 'active',
          addon: { implementationType: 'module', moduleKey },
        })),
    } as never,
    { has: () => true } as never,
    { findByIds: async () => [], findById: async () => null } as never,
  );
  const catalog = {
    listApps: async () =>
      [...new Set([...world.templates.values()].map(({ app }) => app as string))].map((app) => appOf(app)),
    getApp: async (_repository: string, app: string) => appOf(app),
    requireVersion: async (_repository: string, app: string, version: string) => {
      const row = world.templates.get(`${app}@${version}`);

      if (!row) throw new NotFoundException('Version not found');

      return row;
    },
  };
  const appOf = (app: string) => {
    const versions = [...world.templates.values()].filter((row) => row['app'] === app);
    const manifest = versions.at(-1)?.['manifest'] as { version: string } | undefined;

    if (!manifest) throw new NotFoundException('Application not found');

    return {
      repositoryId: REPOSITORY,
      repositoryName: 'official',
      name: app,
      role: versions.at(-1)?.['role'],
      title: { en: app },
      latestVersion: manifest.version,
      versions: versions.map(({ version }) => ({ version, appVersion: '1' })),
    };
  };
  const dns = {
    overview: async (subscriptionId: string) => ({
      grants: (world.grants[subscriptionId] ?? []).map((grant) => ({
        ...grant,
        zone: { kind: 'customer', status: 'active' },
      })),
    }),
    listOwnedRecords: async (subscriptionId: string) =>
      world.records.filter((r) => r.subscriptionId === subscriptionId),
    removeOwnedRecords: async (subscriptionId: string, owner: { ref: string }) => {
      // As the add-on: it goes on and only says how many it removed.
      if (world.dnsBroken) return 0;

      const before = world.records.length;

      world.records = world.records.filter((r) => r.subscriptionId !== subscriptionId || r.ownerRef !== owner.ref);

      return before - world.records.length;
    },
    ensureOwnedRecord: async (
      subscriptionId: string,
      _item: string,
      owner: { ref: string },
      record: { grantId: string; name: string; content: string },
    ) => {
      const root = world.grants[subscriptionId]?.find(({ id }) => id === record.grantId)?.root;

      if (!root) throw new Error('The domain is not available');

      const name = record.name === '@' ? root : `${record.name}.${root}`;

      world.records = world.records.filter((r) => r.name !== name);
      world.records.push({ subscriptionId, ownerRef: owner.ref, name, content: record.content });
    },
  };
  const hostnames = {
    leaseLabel: async (itemId: string, { ref }: { ref: string }) => {
      const hostname = `calm-fox-${world.leases.length + 1}`;

      world.leases.push({ id: randomUUID(), itemId, ref, hostname, dnsZoneId: null, dnsRecordRef: null });

      return hostname;
    },
    listLeases: async (itemId: string, { ref }: { ref: string }) =>
      world.leases.filter((lease) => lease.itemId === itemId && lease.ref === ref),
    recordLeaseDns: async (id: string, dnsZoneId: string | null, dnsRecordRef: string | null) =>
      void Object.assign(world.leases.find((lease) => lease.id === id) as object, { dnsZoneId, dnsRecordRef }),
    moveLease: async (id: string, itemId: string) =>
      void Object.assign(world.leases.find((lease) => lease.id === id) as object, { itemId }),
    releaseLease: async (id: string) => void (world.leases = world.leases.filter((lease) => lease.id !== id)),
  };
  const leasedDns = {
    fqdnOf: async (label: string) => `${label}.apps.example`,
    publish: async (label: string, ip: string) => ({ dnsZoneId: 'zone', dnsRecordRef: `${label}=${ip}` }),
    unpublish: async () => undefined,
  };
  const hosts = {
    inBackground: <T>(work: () => T): T => work(),
    getTarget: async (subscriptionId: string, itemId: string) => {
      const server = items.find(({ item }) => item.id === itemId);

      if (!server?.reachable) throw new Error('The server does not answer');

      return { subscriptionId, itemId, item: server.item };
    },
    exec: async ({ itemId }: { itemId: string }, script: string) => {
      const server = items.find(({ item }) => item.id === itemId) as Server;
      const gateways = [...server.projects].filter(([name]) => name.startsWith('decabill-web-'));

      return {
        code: 0,
        stdout:
          script === gatewayStatesScript(SWARM)
            ? gateways.map(([, { owner, state }]) => `${owner}|${state}|""`).join('\n')
            : '',
        stderr: '',
      };
    },
  };
  const projects = {
    deployOwned: async (
      { itemId }: { itemId: string },
      owner: { ref: string },
      { name, composeYaml }: { name: string; composeYaml: string },
    ) => {
      const { projects } = items.find(({ item }) => item.id === itemId) as Server;

      projects.set(name, {
        composeYaml,
        owner: owner.ref,
        state: 'running',
        deploys: (projects.get(name)?.deploys ?? 0) + 1,
      });
    },
    listOwned: async (itemId: string) =>
      [...(items.find(({ item }) => item.id === itemId) as Server).projects]
        .filter(([, { foreign }]) => !foreign)
        .map(([name, { owner }]) => ({ name, ownerRef: owner })),
    removeOwned: async ({ itemId }: { itemId: string }, _owner: unknown, name: string) =>
      void (items.find(({ item }) => item.id === itemId) as Server).projects.delete(name),
  };
  const publisher = {
    publish: (type: string, data: Record<string, unknown>) => void world.events.push({ type, data }),
  };
  const mail = {
    publishAppInstallationFailed: async (_user: string, data: Record<string, unknown>) => void world.mails.push(data),
  };
  const cast = <T>(value: object | undefined) => (value && world.guarded(value)) as T & never;
  const containers = {
    hosts: cast(real.containers?.hosts ?? hosts),
    projects: cast(real.containers?.projects ?? projects),
    swarms: cast(real.containers?.swarms ?? world.swarms),
  } as never;
  const hostOptions = { load: async () => ({ addresses: [], networks: [] }) };
  const planner = new AppStorePlannerService(
    cast(installations),
    access,
    cast(hostOptions),
    new PortClaimsService(),
    cast(dns),
    cast(hostnames),
    cast(leasedDns),
    cast(entries),
  );
  const events = new AppStoreEventsService(
    publisher as never,
    { resolve: async (_tenant: string, key: string) => void world.resolved.push(key) } as never,
  );
  const runner = new AppStoreOperationsService(
    cast(installations),
    cast(operations),
    access,
    cast(catalog),
    planner,
    events,
    containers,
    { log: async () => undefined } as never,
    publisher as never,
    cast(dns),
    undefined,
    mail as never,
  );
  const common = new AppStoreInstallationsService(
    cast(installations),
    cast(operations),
    access,
    cast(catalog),
    planner,
    runner,
    cast(itemsRepository),
    cast(hostOptions),
    cast(changes),
    cast(dns),
    containers,
    cast(entries),
  );
  const swarmAccess = new AppStoreSwarmAccessService(
    containers,
    access,
    cast(itemsRepository),
    cast(installations),
    cast(entries),
  );
  const webEntry = new AppStoreWebEntryService(
    cast(entries),
    cast(installations),
    cast(operations),
    cast(changes),
    cast(cleanups),
    swarmAccess,
    planner,
    runner,
    containers,
    cast(dns),
  );
  const swarmRunner = new AppStoreSwarmOperationsService(
    cast(installations),
    cast(operations),
    cast(entries),
    cast(changes),
    cast(cleanups),
    swarmAccess,
    cast(catalog),
    planner,
    runner,
    webEntry,
    events,
    containers,
  );

  swarmRunner.secondLookMs = 0;

  const service = new AppStoreSwarmInstallationsService(
    swarmAccess,
    access,
    cast(installations),
    cast(operations),
    cast(changes),
    cast(catalog),
    planner,
    swarmRunner,
    common,
    containers,
  );

  return {
    service,
    swarmRunner,
    webEntry,
    swarmAccess,
    planner,
    common,
    runner,
    installations,
    entries,
    operations,
    changes,
    cleanups,
  };
}
