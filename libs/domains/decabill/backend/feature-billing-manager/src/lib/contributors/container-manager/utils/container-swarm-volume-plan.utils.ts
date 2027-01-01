/** Which server local data belongs to: placement rules, services that have to stay together, defaults (pure). */
import type { SwarmAvailability, SwarmNodeState, SwarmRole } from '../constants/container-swarm.constants';
import type { SwarmNodeFactsRecord } from '../entities/container-swarm-node.entity';
import type { ContainerSwarmVolumeEntity, SwarmVolumeUser } from '../entities/container-swarm-volume.entity';

import type { ComposeMount, ComposeStorage, ComposeStorageService } from './container-compose-storage.utils';
import { volumeDockerName } from './container-compose-storage.utils';

/** Server as far as placement needs it. */
export interface PlacementNode {
  itemId: string;
  role: SwarmRole;
  availability: SwarmAvailability;
  state: SwarmNodeState;
  dockerNodeId: string | null;
  facts: SwarmNodeFactsRecord | null;
}

/** Why a service cannot start although its volume was in use before; null: it can. */
export function volumeWaitText({
  key,
  state,
  placedAt,
  perServer,
  serverName,
}: Pick<ContainerSwarmVolumeEntity, 'key' | 'state' | 'placedAt' | 'perServer' | 'serverName'>): string | null {
  // Global services go on on the other servers.
  if (!placedAt || state === 'ready' || (perServer && state === 'waiting')) return null;

  const name = key.slice(0, 100);
  const texts: Partial<Record<typeof state, string>> = {
    moving: `The volume ${name} is being moved to another server`,
    waiting: `The volume ${name} waits for the server ${serverName}: its data is there`,
    missing: `The data of the volume ${name} is missing on the server ${serverName}`,
    outdated: `The data of the volume ${name} on the server ${serverName} is older than before`,
  };

  return texts[state] ?? `The volume ${name} is not ready on the server ${serverName}`;
}

/**
 * Whether a server fits one placement rule, compared as Docker does. Null: it cannot be told (rule Docker may know,
 * or a server that is not in the swarm yet).
 */
export function matchesConstraint(rule: string, node: PlacementNode): boolean | null {
  const match = /^\s*([a-z][a-z0-9._/-]*)\s*(==|!=)\s*(.*?)\s*$/i.exec(rule);

  if (!match) return null;

  const [, key = '', operator, wanted = ''] = match;
  const actual = constraintValue(key, node);

  if (actual === null) return null;

  return (actual.toLowerCase() === wanted.toLowerCase()) === (operator === '==');
}

function constraintValue(key: string, node: PlacementNode): string | null {
  const lower = key.toLowerCase();

  if (lower === 'node.role') return node.role;

  if (lower === 'node.id') return node.dockerNodeId;

  if (!node.facts) return null;

  if (lower === 'node.hostname') return node.facts.hostname;

  if (lower === 'node.platform.os') return node.facts.os;

  if (lower === 'node.platform.arch') return node.facts.arch;

  if (lower.startsWith('node.labels.')) return node.facts.labels[key.slice('node.labels.'.length)] ?? '';

  if (lower.startsWith('engine.labels.')) return node.facts.engineLabels[key.slice('engine.labels.'.length)] ?? '';

  return null;
}

/** First rule a server does not fit; null: it fits all that can be told. */
export function brokenConstraint(rules: readonly string[], node: PlacementNode): string | null {
  return rules.find((rule) => matchesConstraint(rule, node) === false) ?? null;
}

export function rulesOf(users: readonly SwarmVolumeUser[]): string[] {
  return [...new Set(users.flatMap(({ constraints }) => constraints))];
}

/** Server for new data: ready ones first, workers before managers, the one with the least volumes. */
export function defaultServer(
  nodes: readonly PlacementNode[],
  rules: readonly string[],
  load: ReadonlyMap<string, number>,
): string | null {
  const rank = (node: PlacementNode): number[] => [
    node.state === 'ready' ? 0 : 1,
    node.role === 'worker' ? 0 : 1,
    load.get(node.itemId) ?? 0,
  ];
  const fitting = nodes
    .filter(
      (node) => node.state !== 'leaving' && node.availability === 'active' && brokenConstraint(rules, node) === null,
    )
    .map((node) => ({ node, rank: rank(node) }))
    .sort((a, b) => a.rank.reduce((sum, value, index) => sum || value - (b.rank[index] as number), 0));

  return fitting[0]?.node.itemId ?? null;
}

interface Grouped {
  users: readonly Pick<SwarmVolumeUser, 'stack' | 'service'>[];
}

/** Volumes that have to be on the same server, because one service uses both (also over several services). */
export function volumeGroups<T extends Grouped>(volumes: readonly T[]): T[][] {
  const groups: Array<{ services: Set<string>; volumes: T[] }> = [];

  for (const volume of volumes) {
    const services = new Set(volume.users.map(({ stack, service }) => `${stack}/${service}`));
    const joined = groups.filter((group) => [...services].some((service) => group.services.has(service)));
    const merged = {
      services: new Set([...joined.flatMap((group) => [...group.services]), ...services]),
      volumes: [...joined.flatMap((group) => group.volumes), volume],
    };

    for (const group of joined) groups.splice(groups.indexOf(group), 1);

    groups.push(merged);
  }

  return groups.map((group) => group.volumes);
}

/** One volume of a stack with everybody who uses it. */
export interface StackVolume {
  /** Empty when the file names the Docker volume itself. */
  stackName: string;
  key: string;
  kind: ComposeMount['kind'];
  path: string | null;
  earlierName: string | null;
  fromImage: boolean;
  perServer: boolean;
  /** Names of the volume in the file (or its path); several may mean the same Docker volume. */
  mountKeys: string[];
  /** Used by global and by other services: cannot be both. */
  mixed: boolean;
  users: SwarmVolumeUser[];
}

function isGlobal({ mode }: ComposeStorageService): boolean {
  return mode === 'global' || mode === 'global-job';
}

/** Volumes of a stack by identity; `images`: volumes the images declare, by service. */
export function stackVolumes(
  stack: string,
  storage: ComposeStorage,
  images: ReadonlyMap<string, readonly ImageVolume[]> = new Map(),
): StackVolume[] {
  const volumes = new Map<string, StackVolume>();

  for (const service of storage.services) {
    const global = isGlobal(service);
    const declared = (images.get(service.service) ?? []).map(
      ({ key, target }): ComposeMount => ({
        kind: 'volume',
        key,
        target,
        readOnly: false,
        path: null,
        volumeName: null,
        anonymous: true,
      }),
    );

    for (const mount of [...service.mounts, ...declared]) {
      const { stackName, key } = volumeIdentity(stack, mount);
      const id = JSON.stringify([stackName, key]);
      const user = { stack, service: service.service, target: mount.target, constraints: service.constraints };
      const known = volumes.get(id);

      if (known) {
        known.mixed ||= known.perServer !== global;
        known.users.push(user);

        if (!known.mountKeys.includes(mount.key)) known.mountKeys.push(mount.key);

        continue;
      }

      volumes.set(id, {
        stackName,
        key,
        kind: mount.kind,
        path: mount.path,
        earlierName:
          mount.anonymous || mount.kind !== 'volume'
            ? null
            : (mount.volumeName ?? `${stack}_${mount.key}`).slice(0, 255),
        fromImage: declared.includes(mount),
        perServer: global,
        mixed: false,
        users: [user],
        mountKeys: [mount.key],
      });
    }
  }

  return [...volumes.values()];
}

export interface ImageVolume {
  key: string;
  target: string;
}

/** Known volumes of images, by service, while the service exists and the file has nothing else at their path. */
export function imageVolumes(
  stack: string,
  storage: ComposeStorage,
  rows: ReadonlyArray<{ stackName: string; key: string; fromImage: boolean; users: SwarmVolumeUser[] }>,
): Map<string, ImageVolume[]> {
  const services = new Map(storage.services.map((service) => [service.service, service]));
  const found = new Map<string, ImageVolume[]>();

  for (const { key, users } of rows.filter((row) => row.fromImage && row.stackName === stack)) {
    for (const { service, target } of users) {
      if (services.get(service)?.targets.includes(target) === false) {
        found.set(service, [...(found.get(service) ?? []), { key, target }]);
      }
    }
  }

  return found;
}

type KeptRow = Pick<
  ContainerSwarmVolumeEntity,
  | 'stackName'
  | 'key'
  | 'kind'
  | 'fromImage'
  | 'perServer'
  | 'placedAt'
  | 'decision'
  | 'users'
  | 'state'
  | 'reason'
  | 'candidates'
>;

/**
 * Whether data belongs to a volume, or may. No state and no open decision ever ends that: what is being moved, copied
 * or repaired is still the data of the customer. Only a volume that never had a folder and for which nothing was found
 * has none.
 */
export function mayHaveData({
  kind,
  placedAt,
  decision,
  state,
  reason,
  candidates,
}: Pick<KeptRow, 'kind' | 'placedAt' | 'decision' | 'state' | 'reason' | 'candidates'>): boolean {
  return (
    !!placedAt ||
    decision?.action === 'take_over' ||
    // The path of the customer was chosen where data is.
    (decision?.action === 'start_empty' && (kind === 'bind' || kind === 'device')) ||
    // Found, but not taken over yet, or on a server that could not be searched. Kept volumes are asked about themselves.
    candidates.some(({ source }) => !source.startsWith('volume:')) ||
    (state === 'question' && reason === 'server_unchecked') ||
    reason === 'searching'
  );
}

/** Whether a new volume can go on with kept data; otherwise the customer only learns about it. */
export function canContinue(row: KeptRow, stack: string, volume: Pick<StackVolume, 'kind' | 'perServer'>): boolean {
  return (
    !!row.placedAt &&
    !row.decision &&
    row.kind === 'volume' &&
    volume.kind === 'volume' &&
    row.perServer === volume.perServer &&
    row.users.every((user) => user.stack === stack)
  );
}

/**
 * Volumes with data that a new volume may be the new name of: the stack no longer uses them (`used`: those it does),
 * or nobody does and they are of the same stack, of the same name, or at the same path of an image. Before the volume
 * is created, the customer is asked, also about data it cannot go on with (see {@link canContinue}).
 */
export function keptVolumes<T extends KeptRow>(
  rows: readonly T[],
  used: ReadonlySet<T>,
  stack: string,
  volume: Pick<StackVolume, 'stackName' | 'key' | 'fromImage'>,
): T[] {
  const path = ({ key }: { key: string }) => key.slice(key.indexOf(':'));

  return rows.filter(
    (row) =>
      !used.has(row) &&
      mayHaveData(row) &&
      (row.users.length > 0
        ? row.users.some((user) => user.stack === stack)
        : row.key === volume.key ||
          row.stackName === volume.stackName ||
          (row.fromImage && volume.fromImage && path(row) === path(volume))),
  );
}

/** Volumes per server. */
export function volumeLoad(rows: ReadonlyArray<{ itemId: string | null }>): Map<string, number> {
  const load = new Map<string, number>();

  for (const { itemId } of rows) if (itemId) load.set(itemId, (load.get(itemId) ?? 0) + 1);

  return load;
}

/** Identity of a volume: volumes with a name of their own are the same for every stack of the swarm. */
export function volumeIdentity(stack: string, mount: ComposeMount): { stackName: string; key: string } {
  return mount.volumeName && mount.kind !== 'bind'
    ? { stackName: '', key: mount.volumeName }
    : { stackName: stack, key: mount.key };
}

// ---- services as Docker runs them ----

type Json = Record<string, unknown>;

function record(value: unknown): Json {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : {};
}

const SHARED_TYPES = /^(?:nfs[34]?|cifs|smb3|ceph|(?:fuse\.)?glusterfs|tmpfs)$/;

export interface ServiceStorageFacts {
  name: string;
  stack: string | null;
  /** Ids of Decabill volumes it mounts. */
  volumeIds: string[];
  /** Local data without the protection of Decabill. */
  open: boolean;
}

/**
 * Reads the local data of a running service from its Docker description. `open`: a mount that is not a locked
 * directory, a missing pin, or an update order that runs two containers at once.
 */
export function serviceStorage(
  spec: unknown,
  isSystemPath: (path: string) => boolean,
  volumeIdOf: (directory: string) => string | null,
): ServiceStorageFacts {
  const template = record(record(spec)['TaskTemplate']);
  const mounts = record(template['ContainerSpec'])['Mounts'];
  const rules = record(template['Placement'])['Constraints'];
  const constraints = (Array.isArray(rules) ? rules : []).map((rule) => String(rule).replace(/\s/g, ''));
  const startFirst = [record(spec)['UpdateConfig'], record(spec)['RollbackConfig']].some(
    (config) => record(config)['Order'] === 'start-first',
  );
  const volumeIds: string[] = [];
  let local = false;
  let open = false;

  for (const raw of Array.isArray(mounts) ? mounts : []) {
    const mount = record(raw);
    const source = String(mount['Source'] ?? '');
    const driver = record(record(mount['VolumeOptions'])['DriverConfig']);
    const options = record(driver['Options']);

    if (mount['Type'] === 'bind') {
      if (isSystemPath(source)) continue;

      const id = volumeIdOf(source);

      if (id) volumeIds.push(id);
      else if (mount['ReadOnly'] === true) continue;
      else open = true;
    } else if (mount['Type'] === 'volume' || mount['Type'] === undefined) {
      if (SHARED_TYPES.test(String(options['type'] ?? ''))) continue;

      const id = volumeIdOf(String(options['device'] ?? ''));

      if (id && source === volumeDockerName(id)) volumeIds.push(id);
      else open = true;
    } else {
      continue;
    }

    local = true;
  }

  const pinned = volumeIds.every((id) => constraints.includes(`node.labels.io.decabill.volume.${id}==1`));

  return {
    name: String(record(spec)['Name'] ?? ''),
    stack: String(record(record(spec)['Labels'])['com.docker.stack.namespace'] ?? '') || null,
    volumeIds,
    open: local && (open || !pinned || startFirst),
  };
}

const VOLUME_PATH = /^\/var\/lib\/decabill\/volumes\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/mount$/;

export function volumeIdOfPath(path: string): string | null {
  return VOLUME_PATH.exec(path)?.[1] ?? null;
}
