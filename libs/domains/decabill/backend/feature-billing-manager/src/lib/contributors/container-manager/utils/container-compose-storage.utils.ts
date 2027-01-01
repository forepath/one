/**
 * Local data in compose files: finds it, and writes the file that is sent to a swarm, in which every service with
 * local data is pinned and uses the locked directories of Decabill (pure; exported for tests). Whatever cannot be told
 * apart counts as local data. The stored file stays as the customer wrote it.
 */
import { posix } from 'node:path';

import { type Document, isAlias, isMap, type Node, visit, type YAMLMap } from 'yaml';

import {
  MAX_SWARM_VOLUME_KEY_LENGTH,
  SWARM_DATA_GRACE_PERIOD,
  SWARM_SHORT_GRACE_SECONDS,
  SWARM_VOLUME_DIR_LABEL,
  SWARM_VOLUME_ID_LABEL,
  SWARM_VOLUME_NODE_LABEL_PREFIX,
  SWARM_VOLUMES_DIR,
  type SwarmVolumeKind,
} from '../constants/container-swarm-volumes.constants';

import { escapeVariables, resolveVariables } from './container-compose-variables.utils';
import {
  ComposeDocumentError,
  ComposeTooComplexError,
  parseComposeDocument,
  readComposeYaml,
} from './container-yaml.utils';

export type ComposeVariables = ReadonlyArray<readonly [string, string]>;

/** Local data a service uses. */
export interface ComposeMount {
  kind: SwarmVolumeKind;
  /** What it is called in the stack: volume name, path of the server, or `<service>:<path>` without a name. */
  key: string;
  target: string;
  readOnly: boolean;
  /** Path on the server (`bind` and `device`). */
  path: string | null;
  /** Docker volume the file names itself; null: Docker's own name for the stack. */
  volumeName: string | null;
  /** No volume of an earlier deployment can hold its data (volumes without a name are new for every container). */
  anonymous: boolean;
}

export type ComposeServiceMode = 'replicated' | 'global' | 'replicated-job' | 'global-job';

export interface ComposeStorageService {
  service: string;
  image: string;
  mode: ComposeServiceMode;
  replicas: number;
  startFirst: boolean;
  /** Null: not set in the file. */
  graceSeconds: number | null;
  constraints: string[];
  mounts: ComposeMount[];
  /** Read-only paths of the server that have to exist. */
  readOnlyPaths: string[];
  /** Every path in the container that has a mount. */
  targets: string[];
}

export interface StorageProblem {
  code: 'relative_path' | 'unreadable_mount' | 'replicas';
  service: string;
  value: string;
}

export interface ComposeStorage {
  services: ComposeStorageService[];
  problems: StorageProblem[];
}

/** What the file for the swarm needs to know. */
export interface ComposeStoragePlan {
  /** Volume id by key. */
  volumes: Record<string, string>;
  /** By service: the image as it was checked, and volumes it declares that the file does not mention. */
  images: Record<string, { image: string; volumes: Array<{ key: string; target: string }> }>;
}

type Json = Record<string, unknown>;
type Resolve = (value: string) => string;

/** File systems several servers use at the same time. */
const SHARED_TYPES = new Set(['nfs', 'nfs3', 'nfs4', 'cifs', 'smb3', 'ceph', 'glusterfs', 'fuse.glusterfs']);
/** Belong to the server itself, not to the application. */
const SYSTEM_PATHS =
  /^(?:\/(?:var\/)?run\/(?:docker|containerd\/containerd|systemd\/private)\.sock|\/(?:proc|sys|dev)(?:\/.*)?|\/etc\/(?:localtime|timezone))$/;
/** Not data of the application either: memory, images, and volumes of a cluster storage driver. */
const OTHER_MOUNT_TYPES = new Set(['tmpfs', 'npipe', 'image', 'cluster']);
const MOUNT_PROPAGATIONS = new Set(['private', 'rprivate', 'shared', 'rshared', 'slave', 'rslave']);
/** `max_replicas_per_node` and `rollback_config` need this schema. */
const MIN_SCHEMA_MINOR = 8;
/** Volumes of all services together, with references resolved. */
const MAX_MOUNTS = 1_000;

function record(value: unknown): Json {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : {};
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function volumeDirectory(id: string): string {
  return `${SWARM_VOLUMES_DIR}/${id}`;
}

/** Docker name of a volume; holds the id, so no other volume can have it. */
export function volumeDockerName(id: string): string {
  return `dcb_${id.replaceAll('-', '')}`;
}

export function volumeNodeLabel(id: string): string {
  return `${SWARM_VOLUME_NODE_LABEL_PREFIX}${id}`;
}

export function volumeConstraint(id: string): string {
  return `node.labels.${volumeNodeLabel(id)}==1`;
}

/** Path as Docker compares it: without `//`, `.` and a slash at the end. */
export function cleanPath(path: string): string {
  const clean = posix.normalize(path);

  return clean.length > 1 ? clean.replace(/\/$/, '') : clean;
}

export function isSystemPath(path: string): boolean {
  return SYSTEM_PATHS.test(cleanPath(path));
}

// ---- reading ----

interface ReadMount {
  entry: unknown;
  mount: ComposeMount | null;
  target: string;
  readOnlyPath?: string;
  problem?: StorageProblem;
}

interface MountEntry {
  type: string;
  source: string;
  target: string;
  readOnly: boolean;
}

function mountEntry(raw: unknown, resolve: Resolve): MountEntry | null {
  const text = (value: unknown) => (value === undefined || value === null ? '' : resolve(String(value)).trim());

  if (raw && typeof raw === 'object') {
    const entry = record(raw);
    const source = text(entry['source'] ?? entry['src']);

    return {
      type: text(entry['type']) || 'volume',
      source,
      target: text(entry['target'] ?? entry['destination'] ?? entry['dst']),
      readOnly: text(entry['read_only'] ?? entry['readonly']) === 'true',
    };
  }

  if (typeof raw !== 'string') return null;

  const parts = resolve(raw).split(':');

  if (parts.length > 3) return null;

  const [first = '', second, options = ''] = parts;

  if (second === undefined) return { type: 'volume', source: '', target: first, readOnly: false };

  return {
    type: /^[/.~]/.test(first) ? 'bind' : 'volume',
    source: first,
    target: second,
    readOnly: options.split(',').includes('ro'),
  };
}

type Definition =
  | { kind: 'shared' }
  | { kind: Exclude<SwarmVolumeKind, 'bind'>; path: string | null; name: string | null };

/** What a volume of the file is. Unknown drivers and options are not proof of shared storage. */
function volumeDefinition(raw: unknown, key: string, resolve: Resolve): Definition {
  const definition = record(raw);
  const text = (value: unknown) => (value === undefined || value === null ? '' : resolve(String(value)).trim());
  const external = definition['external'];
  const isExternal = external !== undefined && external !== null && external !== false && text(external) !== 'false';
  const name = text(definition['name'] ?? record(external)['name']) || (isExternal ? key : '') || null;
  const driver = text(definition['driver']) || 'local';

  if (driver !== 'local') return { kind: 'plugin', path: null, name };

  const options = record(definition['driver_opts']);
  const type = text(options['type']).toLowerCase();
  const device = text(options['device']);

  if (SHARED_TYPES.has(type) || type === 'tmpfs') return { kind: 'shared' };

  if (Object.keys(options).length === 0) return { kind: 'volume', path: null, name };

  if (
    device.startsWith('/') &&
    text(options['o'])
      .split(',')
      .some((option) => /^r?bind$/.test(option.trim()))
  ) {
    return isSystemPath(device) ? { kind: 'shared' } : { kind: 'device', path: cleanPath(device), name };
  }

  return { kind: 'plugin', path: null, name };
}

function readMount(service: string, entry: unknown, definitions: Json, resolve: Resolve): ReadMount {
  const parsed = mountEntry(entry, resolve);
  const problem = (code: StorageProblem['code'], value: string): ReadMount => ({
    entry,
    mount: null,
    target: '',
    problem: { code, service, value: value.slice(0, 200) },
  });

  if (!parsed || !parsed.target.startsWith('/')) {
    return problem(
      'unreadable_mount',
      typeof entry === 'string' ? entry : (JSON.stringify(record(entry)['target']) ?? ''),
    );
  }

  const target = cleanPath(parsed.target);
  const { source, readOnly } = parsed;
  const none = { entry, mount: null, target };

  if (OTHER_MOUNT_TYPES.has(parsed.type)) return none;

  if (parsed.type === 'bind') {
    if (!source.startsWith('/')) return problem('relative_path', source);

    const path = cleanPath(source);

    if (isSystemPath(path)) return none;

    if (readOnly) return { ...none, readOnlyPath: path };

    return { ...none, mount: { kind: 'bind', key: path, target, readOnly, path, volumeName: null, anonymous: false } };
  }

  if (parsed.type !== 'volume') return problem('unreadable_mount', parsed.type);

  if (!source) {
    return {
      ...none,
      mount: {
        kind: 'volume',
        key: `${service}:${target}`,
        target,
        readOnly,
        path: null,
        volumeName: null,
        anonymous: true,
      },
    };
  }

  const definition = volumeDefinition(definitions[source], source, resolve);

  if (definition.kind === 'shared') return none;

  return {
    ...none,
    mount: {
      kind: definition.kind,
      key: source,
      target,
      readOnly,
      path: definition.path,
      volumeName: definition.name,
      anonymous: false,
    },
  };
}

const DURATION_UNITS: Readonly<Record<string, number>> = { h: 3600, m: 60, s: 1, ms: 0.001, us: 1e-6, ns: 1e-9 };

/** Durations as Docker writes them (`1m30s`); null when unreadable. */
export function durationSeconds(value: string): number | null {
  const parts = [...value.trim().matchAll(/(\d+(?:\.\d+)?)(h|ms|us|ns|m|s)/g)];

  if (parts.length === 0 || parts.map((part) => part[0]).join('') !== value.trim()) return null;

  return parts.reduce((sum, part) => sum + Number(part[1]) * (DURATION_UNITS[part[2] as string] as number), 0);
}

function readService(name: string, raw: unknown, definitions: Json, resolve: Resolve) {
  const definition = record(raw);
  const deploy = record(definition['deploy']);
  const text = (value: unknown) => (value === undefined || value === null ? '' : resolve(String(value)).trim());
  const mounts = list(definition['volumes']).map((entry) => readMount(name, entry, definitions, resolve));
  const tmpfs = [definition['tmpfs']].flat().map((entry) => cleanPath(text(entry).split(':')[0] || '/'));
  const mode = text(deploy['mode']) || 'replicated';
  const replicas = text(deploy['replicas'] ?? definition['scale']);
  const grace = text(definition['stop_grace_period']);
  const local = mounts.flatMap(({ mount }) => (mount ? [mount] : []));
  const service: ComposeStorageService = {
    service: name,
    image: text(definition['image']),
    mode: (['global', 'replicated-job', 'global-job'] as const).find((entry) => entry === mode) ?? 'replicated',
    replicas: /^\d+$/.test(replicas) ? Number(replicas) : 1,
    startFirst: ['update_config', 'rollback_config'].some(
      (key) => text(record(deploy[key])['order']) === 'start-first',
    ),
    graceSeconds: grace ? durationSeconds(grace) : null,
    constraints: list(record(deploy['placement'])['constraints']).map(text).filter(Boolean),
    mounts: local,
    readOnlyPaths: [...new Set(mounts.flatMap(({ readOnlyPath }) => (readOnlyPath ? [readOnlyPath] : [])))],
    targets: [...new Set([...mounts.map(({ target }) => target), ...(definition['tmpfs'] ? tmpfs : [])])].filter(
      Boolean,
    ),
  };

  return { service, mounts };
}

function resolver(env: ComposeVariables | null): Resolve {
  if (!env) return (value) => value;

  const variables = new Map(env);

  return (value) => resolveVariables(value, variables);
}

/** Local data of every service. `env` null: variables are replaced already. */
export function readComposeStorage(text: string, env: ComposeVariables | null, maxBytes?: number): ComposeStorage {
  const root = record(readComposeYaml(text, maxBytes));
  const definitions = record(root['volumes']);
  const resolve = resolver(env);
  const problems: StorageProblem[] = [];
  const entries = Object.entries(record(root['services']));

  if (entries.reduce((sum, [, raw]) => sum + list(record(raw)['volumes']).length, 0) > MAX_MOUNTS) {
    throw new ComposeTooComplexError(`The compose file has more than ${MAX_MOUNTS} volumes`);
  }

  const services = entries.map(([name, raw]) => {
    const { service, mounts } = readService(name, raw, definitions, resolve);

    problems.push(...mounts.flatMap(({ problem }) => (problem ? [problem] : [])));

    const long = service.mounts.find(({ key }) => key.length > MAX_SWARM_VOLUME_KEY_LENGTH);

    if (long) problems.push({ code: 'unreadable_mount', service: name, value: long.key.slice(0, 100) });

    if (service.mounts.length > 0 && !service.mode.startsWith('global') && service.replicas > 1) {
      problems.push({ code: 'replicas', service: name, value: String(service.replicas) });
    }

    return service;
  });

  return { services, problems };
}

export function storageProblemText({ code, service, value }: StorageProblem): string {
  switch (code) {
    case 'relative_path':
      return `The service ${service} uses the relative path ${value}: a swarm needs the full path on the server`;
    case 'unreadable_mount':
      return `The service ${service} has a volume that cannot be read: ${value}`;
    case 'replicas':
      return `The service ${service} keeps local data and can only run once, not ${value} times. Use shared storage or the replication of the application for more`;
  }
}

/** Things Decabill changes or cannot protect. */
export function storageHints(storage: ComposeStorage) {
  return storage.services
    .filter(({ mounts }) => mounts.length > 0)
    .flatMap(({ service, startFirst, graceSeconds, mounts }) => [
      ...(startFirst ? [{ code: 'stop_first' as const, service, value: 'start-first' }] : []),
      ...(graceSeconds !== null && graceSeconds < SWARM_SHORT_GRACE_SECONDS
        ? [{ code: 'short_grace' as const, service, value: `${Math.round(graceSeconds)}s` }]
        : []),
      ...mounts
        .filter(({ kind }) => kind === 'plugin')
        .map(({ key }) => ({ code: 'unlocked_volume' as const, service, value: key })),
    ]);
}

// ---- writing ----

/** Every reference written out: a part that is changed for one service must not change others. */
function expandAliases(document: Document): void {
  visit(document, {
    Alias: (_key, alias) => {
      const node = alias.resolve(document) as Node | undefined;

      if (!node || isAlias(node)) throw new ComposeDocumentError('The compose file is not valid YAML');

      return node.clone() as Node;
    },
  });
  visit(document, {
    Node: (_key, node) => {
      delete (node as { anchor?: string }).anchor;
    },
  });
}

/** Map below a map; copied from the resolved value when it comes from a merge or is missing. */
function childMap(document: Document, parent: YAMLMap, key: string, value: unknown): YAMLMap {
  const current = parent.get(key, true) as unknown;

  if (isMap(current)) return current as YAMLMap;

  const created = document.createNode(record(value)) as unknown as YAMLMap;

  parent.set(key, created);

  return created;
}

function writtenMount(entry: unknown, mount: ComposeMount, id: string): Json {
  const raw = record(entry);
  const options = typeof entry === 'string' ? (entry.split(':')[2] ?? '').split(',') : [];
  const readOnly = mount.readOnly ? { read_only: true } : {};
  const target = escapeVariables(mount.target);

  if (mount.kind === 'bind') {
    const propagation =
      record(raw['bind'])['propagation'] ?? options.find((option) => MOUNT_PROPAGATIONS.has(option.trim()));

    return {
      type: 'bind',
      source: `${volumeDirectory(id)}/mount`,
      target,
      ...readOnly,
      ...(propagation ? { bind: { propagation } } : {}),
    };
  }

  const volume = {
    ...record(raw['volume']),
    ...(options.includes('nocopy') ? { nocopy: true } : {}),
  };

  return {
    type: 'volume',
    source: volumeDockerName(id),
    target,
    ...readOnly,
    ...(Object.keys(volume).length > 0 ? { volume } : {}),
  };
}

function volumeEntry(id: string): Json {
  const directory = volumeDirectory(id);

  return {
    name: volumeDockerName(id),
    driver: 'local',
    driver_opts: { type: 'none', o: 'bind', device: `${directory}/mount` },
    labels: { [SWARM_VOLUME_ID_LABEL]: id, [SWARM_VOLUME_DIR_LABEL]: directory },
  };
}

function mustHaveId(plan: ComposeStoragePlan, key: string): string {
  const id = plan.volumes[key];

  // Never sent to Docker without protection.
  if (!id) throw new ComposeDocumentError(`The volume ${key.slice(0, 100)} is not prepared`);

  return id;
}

/** The file for the swarm: pinned services, locked volumes, never two containers at once, time to stop cleanly. */
export function withLocalStorage(text: string, env: ComposeVariables, plan: ComposeStoragePlan): string {
  const root = record(readComposeYaml(text));
  const definitions = record(root['volumes']);
  const resolve = resolver(env);
  const document = parseComposeDocument(text);

  if (!isMap(document.contents)) throw new ComposeDocumentError('The compose file is not valid YAML');

  expandAliases(document);

  const contents = document.contents as unknown as YAMLMap;
  const services = childMap(document, contents, 'services', root['services']);
  const used = new Set<string>();

  for (const [name, raw] of Object.entries(record(root['services']))) {
    const definition = record(raw);
    const { service, mounts } = readService(name, raw, definitions, resolve);
    const image = plan.images[name];
    const extra = image?.volumes ?? [];

    if (image) childMap(document, services, name, raw).set('image', escapeVariables(image.image));

    if (service.mounts.length === 0 && extra.length === 0) continue;

    const node = childMap(document, services, name, raw);
    const ids = new Set<string>();
    const entries = mounts.map(({ entry, mount }) => {
      if (!mount) return entry;

      const id = mustHaveId(plan, mount.key);

      ids.add(id);

      if (mount.kind === 'plugin') return entry;

      if (mount.kind !== 'bind') used.add(id);

      return writtenMount(entry, mount, id);
    });

    for (const { key, target } of extra) {
      const id = mustHaveId(plan, key);

      ids.add(id);
      used.add(id);
      entries.push({ type: 'volume', source: volumeDockerName(id), target: escapeVariables(target) });
    }

    node.set('volumes', document.createNode(entries));

    if (definition['stop_grace_period'] === undefined || definition['stop_grace_period'] === null) {
      node.set('stop_grace_period', SWARM_DATA_GRACE_PERIOD);
    }

    const deploy = record(definition['deploy']);
    const deployNode = childMap(document, node, 'deploy', deploy);
    const placement = record(deploy['placement']);

    deployNode.set(
      'placement',
      document.createNode({
        ...placement,
        constraints: [...list(placement['constraints']), ...[...ids].map(volumeConstraint)],
        ...(service.mode === 'replicated' ? { max_replicas_per_node: 1 } : {}),
      }),
    );

    if (!service.mode.endsWith('-job')) {
      for (const key of ['update_config', 'rollback_config']) {
        deployNode.set(key, document.createNode({ ...record(deploy[key]), order: 'stop-first' }));
      }
    }
  }

  if (used.size > 0) {
    const volumes = childMap(document, contents, 'volumes', definitions);

    for (const id of used) volumes.set(volumeDockerName(id), document.createNode(volumeEntry(id)));
  }

  const version = /^3(?:\.(\d+))?$/.exec(String(root['version'] ?? ''));

  if (version && Number(version[1] ?? 0) < MIN_SCHEMA_MINOR) {
    contents.set('version', document.createNode(`3.${MIN_SCHEMA_MINOR}`));
  }

  return document.toString({ lineWidth: 0 });
}

/**
 * Last look at the file as Docker itself resolved it: names a service that would start with local data that is not
 * locked and pinned, or null.
 */
export function unprotectedService(
  text: string,
  plan: { ids: string[]; pluginKeys: string[] },
  maxBytes?: number,
): string | null {
  const { services, problems } = readComposeStorage(text, null, maxBytes);
  const paths = new Map(plan.ids.map((id) => [`${volumeDirectory(id)}/mount`, id]));

  if (problems[0]) return problems[0].service;

  const open = services.find(
    ({ mounts, constraints, startFirst }) =>
      mounts.length > 0 &&
      (startFirst ||
        mounts.some(({ kind, key, path }) => {
          if (kind === 'plugin') return !plan.pluginKeys.some((known) => key === known || key.endsWith(`_${known}`));

          const id = path ? paths.get(path) : undefined;

          return !id || !constraints.includes(volumeConstraint(id));
        }) ||
        !constraints.some((entry) => entry.startsWith(`node.labels.${SWARM_VOLUME_NODE_LABEL_PREFIX}`))),
  );

  return open?.service ?? null;
}
