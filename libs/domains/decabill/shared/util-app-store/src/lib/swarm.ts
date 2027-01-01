import type { TemplateManifest } from './manifest';
import { parseComposeSize } from './resources';

/**
 * What a compose file may use to be installable into a Docker Swarm. `docker stack deploy` ignores much of what it does
 * not know with nothing but a warning, or drops it without one: everything that would get lost is refused here, and
 * everything Decabill translates (see `renderSwarmInstallation`) is accepted.
 */

type Mapping = Record<string, unknown>;

export interface SwarmLintProblem {
  message: string;
  service?: string;
}

/** Keys Docker Swarm carries, or Decabill translates. */
const SWARM_SERVICE_KEYS: ReadonlySet<string> = new Set([
  'cap_add',
  'cap_drop',
  'command',
  'configs',
  'credential_spec',
  'depends_on',
  'deploy',
  'dns',
  'dns_search',
  'entrypoint',
  'environment',
  'expose',
  'extra_hosts',
  'healthcheck',
  'hostname',
  'image',
  'init',
  'labels',
  'logging',
  'networks',
  'oom_score_adj',
  'read_only',
  'restart',
  'security_opt',
  'shm_size',
  'stdin_open',
  'stop_grace_period',
  'stop_signal',
  'sysctls',
  'tmpfs',
  'tty',
  'ulimits',
  'user',
  'volumes',
  'working_dir',
]);
/** Keys the general rules report already. */
const REPORTED_ELSEWHERE: ReadonlySet<string> = new Set([
  'build',
  'container_name',
  'extends',
  'profiles',
  'ports',
  'links',
  'external_links',
  'volumes_from',
  'cgroup_parent',
]);
/** Variables of the shell that deploys a stack: a value cannot replace them (bash refuses some), or must not. */
const RESERVED_ENV_KEY =
  /^(?:PATH|IFS|HOME|ENV|SHELL|SHELLOPTS|BASHOPTS|BASH|BASH_.*|UID|EUID|PPID|GROUPS|RANDOM|SRANDOM|SECONDS|LINENO|DIRSTACK|FUNCNAME|EPOCHSECONDS|EPOCHREALTIME|LD_.*|DOCKER_.*)$/;
const NO_NEW_PRIVILEGES = /^no-new-privileges(?:[:=]true)?$/;
const RESTART_POLICY = /^(?:no|always|unless-stopped|on-failure(?::[1-9]\d{0,3})?)$/;

function mapping(value: unknown): Mapping {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Mapping) : {};
}

function list(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;

  return value === undefined || value === null ? [] : [value];
}

/** Short `tmpfs` entry (`/run`, `/tmp:size=64m`); null: it has an option a swarm would lose. */
export function parseTmpfs(entry: unknown): { target: string; size: number | null } | null {
  const [target = '', options, ...rest] = typeof entry === 'string' ? entry.split(':') : [];

  if (!target.startsWith('/') || rest.length > 0) return null;

  if (options === undefined) return { target, size: null };

  const size = /^size=([^,]+)$/.exec(options)?.[1];
  const bytes = size === undefined ? null : parseComposeSize(size);

  return bytes === null ? null : { target, size: bytes };
}

export function asksForNoNewPrivileges(service: Mapping): boolean {
  return list(service['security_opt']).some((option) => NO_NEW_PRIVILEGES.test(String(option)));
}

/** Services that run once: `restart: "no"`, or others wait for them to complete. */
export function oneTimeServices(services: Mapping): Set<string> {
  const names = new Set<string>();

  for (const [name, raw] of Object.entries(services)) {
    const service = mapping(raw);

    if (service['restart'] === 'no') names.add(name);

    for (const [other, condition] of Object.entries(mapping(service['depends_on']))) {
      if (mapping(condition)['condition'] === 'service_completed_successfully') names.add(other);
    }
  }

  return names;
}

function usesNamedVolume(service: Mapping): boolean {
  return list(service['volumes']).some((volume) =>
    typeof volume === 'string' ? volume.includes(':') : (mapping(volume)['type'] ?? 'volume') === 'volume',
  );
}

function serviceProblems(service: Mapping): string[] {
  const problems: string[] = [];

  for (const key of Object.keys(service)) {
    if (!SWARM_SERVICE_KEYS.has(key) && !REPORTED_ELSEWHERE.has(key) && !key.startsWith('x-')) {
      problems.push(`${key} does not exist in a swarm`);
    }
  }

  for (const option of list(service['security_opt'])) {
    if (!NO_NEW_PRIVILEGES.test(String(option))) problems.push(`security_opt ${String(option)} gets lost in a swarm`);
  }

  if (service['restart'] !== undefined && !RESTART_POLICY.test(String(service['restart']))) {
    problems.push(`restart ${String(service['restart'])} is not a restart policy`);
  }

  for (const entry of list(service['tmpfs'])) {
    if (!parseTmpfs(entry)) problems.push(`tmpfs ${String(entry)}: only a path and size= work in a swarm`);
  }

  if (service['shm_size'] !== undefined && parseComposeSize(service['shm_size']) === null) {
    problems.push('shm_size is not a size');
  }

  for (const volume of list(service['volumes'])) {
    // The general rule can be waived for a trusted repository; in a swarm the path would differ per server.
    const source = typeof volume === 'string' ? (volume.split(':')[0] ?? '') : '';

    if (mapping(volume)['type'] === 'bind' || (source.includes('/') && String(volume).includes(':'))) {
      problems.push('host paths and the Docker socket cannot be mounted in a swarm');
    }
  }

  const hosts = Array.isArray(service['extra_hosts'])
    ? service['extra_hosts'].map(String)
    : Object.values(mapping(service['extra_hosts'])).map(String);

  if (hosts.some((host) => host.includes('host-gateway'))) problems.push('host-gateway does not exist in a swarm');

  const deploy = mapping(service['deploy']);
  const mode = String(deploy['mode'] ?? 'replicated');

  if (usesNamedVolume(service) && (mode.startsWith('global') || Number(deploy['replicas'] ?? 1) > 1)) {
    problems.push('a service with a volume runs exactly once');
  }

  return problems;
}

/** Problems of a compose document (already accepted by the general rules) as a stack of a swarm. */
export function lintSwarmCompose(
  compose: unknown,
  manifest: TemplateManifest,
  role: 'app' | 'ingress' = 'app',
): SwarmLintProblem[] {
  const root = mapping(compose);
  const problems: SwarmLintProblem[] = [];

  if (role === 'ingress') problems.push({ message: 'the shared entry point is not installable into a swarm' });

  if (manifest.requires.host.length > 0) {
    problems.push({
      message: `host preparations (${manifest.requires.host.join(', ')}) exist for single servers only`,
    });
  }

  for (const { key } of manifest.env) {
    if (RESERVED_ENV_KEY.test(key)) problems.push({ message: `${key} is used by the shell that deploys a stack` });
  }

  if (Object.keys(mapping(root['secrets'])).length > 0) {
    problems.push({ message: 'secrets from a value do not exist in a swarm (use configs or environment)' });
  }

  for (const [name, raw] of Object.entries(mapping(root['configs']))) {
    if (typeof mapping(raw)['content'] !== 'string') problems.push({ message: `config ${name} needs content` });
  }

  for (const [name, raw] of Object.entries(mapping(root['networks']))) {
    const driver = mapping(raw)['driver'];

    if (driver !== undefined && driver !== 'overlay') {
      problems.push({ message: `network ${name}: driver ${String(driver)} does not span servers` });
    }
  }

  for (const [service, raw] of Object.entries(mapping(root['services']))) {
    for (const message of new Set(serviceProblems(mapping(raw)))) problems.push({ service, message });
  }

  return problems;
}
