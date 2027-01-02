import {
  MAX_SWARM_VOLUME_KEY_LENGTH,
  SWARM_SHORT_GRACE_SECONDS,
  SWARM_VOLUME_NODE_LABEL_PREFIX,
} from '../../constants/container-swarm-volumes.constants';
import type { StackHint } from '../../types/compose-files.types';
import {
  type ReadMount,
  type ComposeStorage,
  type ComposeStorageService,
  type ComposeVariables,
  type StorageProblem,
} from '../../types/compose-storage.types';
import { record } from '../json.utils';
import { volumeConstraint, volumeDirectory } from '../volumes/volume-names.utils';

import { readMount } from './compose-mounts.utils';
import { type Resolve, list, cleanPath, resolver } from './compose-paths.utils';
import { ComposeTooComplexError } from './compose-too-complex-error.utils';
import { readComposeYaml } from './compose-yaml.utils';

/** Volumes of all services together, with references resolved. */
const MAX_MOUNTS = 1_000;
const DURATION_UNITS: Readonly<Record<string, number>> = { h: 3600, m: 60, s: 1, ms: 0.001, us: 1e-6, ns: 1e-9 };

/** Durations as Docker writes them (`1m30s`); null when unreadable. */
export function durationSeconds(value: string): number | null {
  const parts = [...value.trim().matchAll(/(\d+(?:\.\d+)?)(h|ms|us|ns|m|s)/g)];

  if (parts.length === 0 || parts.map((part) => part[0]).join('') !== value.trim()) return null;

  return parts.reduce((sum, part) => sum + Number(part[1]) * (DURATION_UNITS[part[2] as string] as number), 0);
}

export function readService(
  name: string,
  raw: unknown,
  definitions: Record<string, unknown>,
  resolve: Resolve,
): { service: ComposeStorageService; mounts: ReadMount[] } {
  const definition = record(raw);
  const deploy = record(definition['deploy']);
  const text = (value: unknown): string => (value === undefined || value === null ? '' : resolve(String(value)).trim());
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
export function storageHints(storage: ComposeStorage): StackHint[] {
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
