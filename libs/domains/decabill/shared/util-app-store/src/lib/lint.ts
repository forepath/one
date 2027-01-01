import { APP_STORE_LIMITS, type LintExceptionRule, RESERVED_HOST_NAME, RESERVED_NETWORK_KEY } from './constants';
import { checkExpressions, type ExpressionScope } from './expressions';
import { parseYamlDocument, TemplateFormatError, type TemplateManifest, templateTargets } from './manifest';
import { hostNamesOf } from './render';
import { suggestionProblems } from './resources';
import { lintSwarmCompose } from './swarm';

/**
 * Policy lint of a template version (compose file + manifest). Errors make a version not installable; warnings are
 * shown to admins. A trusted (official) repository may waive a few rules per service with a reason
 * (`manifest.exceptions`); nothing else can be waived.
 */

export interface LintIssue {
  rule: string;
  severity: 'error' | 'warning';
  message: string;
  service?: string;
}

export interface LintOptions {
  /** Repository is trusted (official): `exceptions` of the manifest apply. */
  trusted: boolean;
  /** Role of the app (`ingress` may publish its own entry points through the manifest like others). */
  role?: 'app' | 'ingress';
}

/** OSI-approved licences accepted for store apps (SPDX ids; source-available licences are refused). */
export const ALLOWED_LICENSES: ReadonlySet<string> = new Set([
  '0BSD',
  'AFL-3.0',
  'AGPL-3.0-only',
  'AGPL-3.0-or-later',
  'Apache-2.0',
  'Artistic-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'BSL-1.0',
  'CDDL-1.0',
  'EPL-2.0',
  'EUPL-1.2',
  'GPL-2.0-only',
  'GPL-2.0-or-later',
  'GPL-3.0-only',
  'GPL-3.0-or-later',
  'ISC',
  'LGPL-2.1-only',
  'LGPL-2.1-or-later',
  'LGPL-3.0-only',
  'LGPL-3.0-or-later',
  'MIT',
  'MPL-2.0',
  'OSL-3.0',
  'PHP-3.01',
  'PostgreSQL',
  'Python-2.0',
  'Unlicense',
  'Zlib',
]);

/** Capabilities a service may add without an exception. */
const SAFE_CAPABILITIES = new Set(['CHOWN', 'DAC_OVERRIDE', 'FOWNER', 'SETGID', 'SETUID', 'NET_BIND_SERVICE', 'KILL']);
const ALLOWED_TOP_LEVEL = new Set(['services', 'volumes', 'networks', 'configs', 'secrets']);
const REFUSED_SERVICE_KEYS: Record<string, string> = {
  build: 'services must use published images (no build)',
  container_name: 'fixed container names break several installations on one server',
  extends: 'extends is not supported (one self-contained compose file)',
  profiles: 'profiles are not supported (every service is started)',
  ports: 'publish ports through the manifest (ports), not in the compose file',
  links: 'links are not supported (use the project network)',
  external_links: 'external links are not supported',
  volumes_from: 'volumes_from is not supported (it mounts the volumes of other containers)',
  cgroup_parent: 'cgroup_parent is not supported',
};
/**
 * Every other key a service may have. A list of what is accepted: Compose gets new ways into the server with new
 * versions (`use_api_socket`, `provider`, hooks that run privileged, ...), and an unknown key must not pass.
 */
const ALLOWED_SERVICE_KEYS: ReadonlySet<string> = new Set([
  'attach',
  'cap_add',
  'cap_drop',
  'cgroup',
  'command',
  'configs',
  'cpu_percent',
  'cpu_period',
  'cpu_quota',
  'cpu_shares',
  'cpus',
  'cpuset',
  'depends_on',
  'deploy',
  'device_cgroup_rules',
  'devices',
  'dns',
  'dns_opt',
  'dns_search',
  'domainname',
  'entrypoint',
  'env_file',
  'environment',
  'expose',
  'extra_hosts',
  'group_add',
  'healthcheck',
  'hostname',
  'image',
  'init',
  'ipc',
  'labels',
  'logging',
  'mac_address',
  'mem_limit',
  'mem_reservation',
  'mem_swappiness',
  'memswap_limit',
  'network_mode',
  'networks',
  'oom_score_adj',
  'pid',
  'pids_limit',
  'platform',
  'privileged',
  'pull_policy',
  'read_only',
  'restart',
  'runtime',
  'secrets',
  'security_opt',
  'shm_size',
  'stdin_open',
  'stop_grace_period',
  'stop_signal',
  'storage_opt',
  'sysctls',
  'tmpfs',
  'tty',
  'ulimits',
  'user',
  'userns_mode',
  'uts',
  'volumes',
  'working_dir',
]);
const ALLOWED_DEPLOY_KEYS: ReadonlySet<string> = new Set([
  'endpoint_mode',
  'labels',
  'mode',
  'placement',
  'replicas',
  'resources',
  'restart_policy',
  'rollback_config',
  'update_config',
]);
/** Keys of a service that must be a list: another form would pass the checks below unseen. */
const LIST_SERVICE_KEYS = ['cap_add', 'devices', 'device_cgroup_rules', 'security_opt', 'volumes'] as const;
const ALLOWED_VOLUME_TYPES = new Set(['bind', 'tmpfs', 'volume']);
/** Own namespaces; everything else belongs to the server or to another container. */
const OWN_NAMESPACES: Record<string, readonly string[]> = {
  cgroup: ['private'],
  ipc: ['none', 'private', 'shareable'],
  network_mode: ['none'],
  pid: [],
  userns_mode: [],
  uts: [],
};
const NO_NEW_PRIVILEGES = /^no-new-privileges(?:[:=]true)?$/;
const BRIDGE_OPTIONS = new Set(['com.docker.network.driver.mtu', 'com.docker.network.bridge.enable_icc']);
/** Logs stay on the server: other drivers send them somewhere, from the Docker daemon and not from the container. */
const LOCAL_LOG_DRIVERS: ReadonlySet<string> = new Set(['journald', 'json-file', 'local', 'none']);
const LOG_OPTIONS: ReadonlySet<string> = new Set([
  'compress',
  'env',
  'env-regex',
  'labels',
  'labels-regex',
  'max-buffer-size',
  'max-file',
  'max-size',
  'mode',
  'tag',
]);
/**
 * Service keys whose values may use compose interpolation. Compose resolves `${...}` before it applies a key, so a
 * variable anywhere else (privileged, network_mode, pid, volumes, security_opt, ...) would hide the value from the
 * checks below; those keys must be literal.
 */
const INTERPOLATION_SERVICE_KEYS = new Set(['environment', 'command', 'entrypoint', 'healthcheck']);

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];

  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
}

/** Every string anywhere in a value (for the variable check). */
function collectStrings(value: unknown, out: string[] = [], depth = 0): string[] {
  if (depth > 32) return out;

  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach((entry) => collectStrings(entry, out, depth + 1));
  else if (value && typeof value === 'object') {
    for (const [key, entry] of Object.entries(value)) {
      out.push(key);
      collectStrings(entry, out, depth + 1);
    }
  }

  return out;
}

/** Compose interpolation variables used in a text (`$VAR`, `${VAR}`, `${VAR:-x}`; `$$` is a literal `$`). */
export function composeVariables(text: string): string[] {
  const names: string[] = [];

  for (const match of text.matchAll(/\$\$|\$\{([A-Za-z_][A-Za-z0-9_]*)|\$([A-Za-z_][A-Za-z0-9_]*)/g)) {
    const name = match[1] ?? match[2];

    if (name) names.push(name);
  }

  return names;
}

/** Paths of `<<` keys that are left after reading: Compose would merge what the checks did not see. */
function mergeKeys(value: unknown, path = '', depth = 0): string[] {
  if (!value || typeof value !== 'object' || depth > 32) return [];

  return Object.entries(value).flatMap(([key, entry]) => [
    ...(key === '<<' ? [path || 'the file'] : []),
    ...mergeKeys(entry, path ? `${path}.${key}` : key, depth + 1),
  ]);
}

/** Names a service takes from the environment of the process that runs Compose. */
function passedVariables(environment: unknown): string[] {
  return Array.isArray(environment)
    ? strings(environment).filter((entry) => !entry.includes('='))
    : Object.entries(record(environment) ?? {}).flatMap(([key, value]) => (value === null ? [key] : []));
}

function labelKeysOf(labels: unknown): string[] {
  return Array.isArray(labels)
    ? strings(labels).map((label) => label.split('=')[0] ?? '')
    : Object.keys(record(labels) ?? {});
}

/** Names in `extra_hosts`, a mapping or a list of `name=address` and `name:address`. */
function extraHostsOf(value: unknown): string[] {
  return Array.isArray(value)
    ? value.map((entry) => String(entry).split(/[=:]/)[0] ?? '')
    : Object.keys(record(value) ?? {});
}

function loggingProblems(value: unknown): string[] {
  if (value === undefined || value === null) return [];

  const logging = record(value);

  if (!logging) return ['logging must be a mapping'];

  const { driver, options, ...others } = logging;

  return [
    ...Object.keys(others).map((key) => `logging.${key} is not supported`),
    ...(driver === undefined || LOCAL_LOG_DRIVERS.has(String(driver))
      ? []
      : [`logging driver ${String(driver)}: only ${[...LOCAL_LOG_DRIVERS].join(', ')} keep the logs on the server`]),
    ...(options === undefined || options === null || record(options) ? [] : ['logging.options must be a mapping']),
    ...Object.keys(record(options) ?? {})
      .filter((key) => !LOG_OPTIONS.has(key))
      .map((key) => `logging option ${key} is not supported`),
  ];
}

function interpolates(value: unknown): boolean {
  return collectStrings(value).some((text) => composeVariables(text).length > 0);
}

/** Keys of the compose document that use interpolation where only literal values are accepted. */
function interpolationOutsideAllowedKeys(root: Record<string, unknown>): Array<{ path: string; service?: string }> {
  const found: Array<{ path: string; service?: string }> = [];

  for (const [key, value] of Object.entries(root)) {
    if (key === 'services' || key.startsWith('x-')) continue;

    if (key === 'configs') {
      for (const [name, entry] of Object.entries(record(value) ?? {})) {
        for (const [field, fieldValue] of Object.entries(record(entry) ?? {})) {
          if (field !== 'content' && interpolates(fieldValue)) found.push({ path: `configs.${name}.${field}` });
        }
      }

      continue;
    }

    if (interpolates({ [key]: value })) found.push({ path: key });
  }

  for (const [service, definition] of Object.entries(record(root['services']) ?? {})) {
    if (interpolates(service)) found.push({ path: `services.${service}` });

    for (const [key, value] of Object.entries(record(definition) ?? {})) {
      if (!INTERPOLATION_SERVICE_KEYS.has(key) && interpolates({ [key]: value })) {
        found.push({ path: `services.${service}.${key}`, service });
      }
    }
  }

  return found;
}

/** Image references must carry a tag other than `latest` (digest pinning recommended). */
function imageIssues(image: string, service: string): LintIssue[] {
  const issues: LintIssue[] = [];
  const [reference, digest] = image.split('@');
  const lastSegment = (reference ?? '').split('/').at(-1) ?? '';
  const tag = lastSegment.includes(':') ? lastSegment.split(':').at(-1) : undefined;

  if (!digest && (!tag || tag === 'latest')) {
    issues.push({
      rule: 'unpinned-image',
      severity: 'error',
      service,
      message: `${image} needs a version tag or digest (not latest)`,
    });
  } else if (!digest) {
    issues.push({
      rule: 'image-digest',
      severity: 'warning',
      service,
      message: `${image} is not pinned by digest`,
    });
  }

  if (/\$/.test(image)) {
    issues.push({ rule: 'unpinned-image', severity: 'error', service, message: 'images may not use variables' });
  }

  return issues;
}

/** Host path of a short or long volume definition (null for named volumes and tmpfs). */
function hostPathOf(volume: unknown): string | null {
  if (typeof volume === 'string') {
    const source = volume.split(':')[0] ?? '';

    return source.startsWith('/') || source.startsWith('.') || source.startsWith('~') || source.includes('/')
      ? source
      : null;
  }

  const definition = record(volume);

  if (!definition) return null;

  return definition['type'] === 'bind' ? String(definition['source'] ?? '') : null;
}

function namedVolumeOf(volume: unknown): string | null {
  if (typeof volume === 'string') {
    const parts = volume.split(':');

    return parts.length > 1 && hostPathOf(volume) === null ? (parts[0] ?? null) : null;
  }

  const definition = record(volume);

  return definition && (definition['type'] === 'volume' || definition['type'] === undefined) && definition['source']
    ? String(definition['source'])
    : null;
}

/** Lints a parsed compose document against the manifest. */
export function lintCompose(compose: unknown, manifest: TemplateManifest, options: LintOptions): LintIssue[] {
  const issues: LintIssue[] = [];
  const add = (issue: LintIssue) => issues.push(issue);
  const waived = (rule: LintExceptionRule, service: string) =>
    options.trusted && manifest.exceptions.some((entry) => entry.rule === rule && entry.service === service);
  const root = record(compose);

  if (!root) {
    return [{ rule: 'compose', severity: 'error', message: 'the compose file must be a mapping' }];
  }

  for (const key of Object.keys(root)) {
    if (!ALLOWED_TOP_LEVEL.has(key) && !key.startsWith('x-')) {
      add({ rule: 'compose', severity: 'error', message: `top-level ${key} is not supported` });
    }
  }

  for (const path of mergeKeys(root)) {
    add({ rule: 'compose', severity: 'error', message: `${path}: this form of the merge key << is not supported` });
  }

  const envKeys = new Set(manifest.env.map((entry) => entry.key));
  const undeclared = (name: string) => ({
    rule: 'undeclared-variable',
    severity: 'error' as const,
    message: `\${${name}} is not an env entry of the manifest`,
  });
  const services = record(root['services']);

  if (!services || Object.keys(services).length === 0) {
    add({ rule: 'compose', severity: 'error', message: 'the compose file needs services' });

    return issues;
  }

  const topVolumes = record(root['volumes']) ?? {};
  const topNetworks = record(root['networks']) ?? {};

  for (const [name, definition] of Object.entries(topVolumes)) {
    const volume = record(definition) ?? {};
    const opts = record(volume['driver_opts']) ?? {};

    if (volume['external'] !== undefined || volume['name'] !== undefined) {
      add({ rule: 'volumes', severity: 'error', message: `volume ${name}: external or fixed names are not supported` });
    }

    if (volume['driver'] !== undefined && volume['driver'] !== 'local') {
      add({ rule: 'volumes', severity: 'error', message: `volume ${name}: driver ${String(volume['driver'])}` });
    }

    if (opts['device'] !== undefined || String(opts['o'] ?? '').includes('bind') || opts['type'] === 'none') {
      add({ rule: 'host-path', severity: 'error', message: `volume ${name}: bind-backed volumes are not supported` });
    }
  }

  for (const [name, definition] of Object.entries(topNetworks)) {
    const network = record(definition) ?? {};

    if (network['external'] !== undefined || network['name'] !== undefined) {
      add({
        rule: 'networks',
        severity: 'error',
        message: `network ${name}: external or fixed names are added by Decabill, not the template`,
      });
    }

    if (RESERVED_NETWORK_KEY.test(name)) {
      add({ rule: 'networks', severity: 'error', message: `network ${name}: the name is reserved for Decabill` });
    }

    for (const option of Object.keys(record(network['driver_opts']) ?? {})) {
      if (!BRIDGE_OPTIONS.has(option)) {
        add({ rule: 'networks', severity: 'error', message: `network ${name}: option ${option} is not supported` });
      }
    }

    if (network['driver'] !== undefined && !['bridge', 'overlay'].includes(String(network['driver']))) {
      add({ rule: 'networks', severity: 'error', message: `network ${name}: driver ${String(network['driver'])}` });
    }
  }

  for (const kind of ['configs', 'secrets'] as const) {
    for (const [name, definition] of Object.entries(record(root[kind]) ?? {})) {
      const entry = record(definition) ?? {};

      if (entry['file'] !== undefined || entry['external'] !== undefined) {
        add({
          rule: kind,
          severity: 'error',
          message: `${kind} ${name}: only content and environment sources are supported`,
        });
      }

      for (const key of Object.keys(entry)) {
        if (!['content', 'environment', 'file', 'external', 'labels'].includes(key) && !key.startsWith('x-')) {
          add({ rule: kind, severity: 'error', message: `${kind} ${name}: ${key} is not supported` });
        }
      }

      if (entry['environment'] !== undefined && !envKeys.has(String(entry['environment']))) {
        add(undeclared(String(entry['environment'])));
      }
    }
  }

  for (const [service, raw] of Object.entries(services)) {
    const definition = record(raw);

    if (!definition) {
      add({ rule: 'compose', severity: 'error', service, message: 'service definition must be a mapping' });
      continue;
    }

    for (const [key, message] of Object.entries(REFUSED_SERVICE_KEYS)) {
      if (definition[key] !== undefined)
        add({ rule: key === 'ports' ? 'ports' : 'compose', severity: 'error', service, message });
    }

    for (const key of Object.keys(definition)) {
      if (!ALLOWED_SERVICE_KEYS.has(key) && !Object.hasOwn(REFUSED_SERVICE_KEYS, key) && !key.startsWith('x-')) {
        add({ rule: 'compose', severity: 'error', service, message: `${key} is not supported` });
      }
    }

    for (const key of LIST_SERVICE_KEYS) {
      if (definition[key] !== undefined && definition[key] !== null && !Array.isArray(definition[key])) {
        add({ rule: 'compose', severity: 'error', service, message: `${key} must be a list` });
      }
    }

    if (typeof definition['image'] !== 'string' || !definition['image'].trim()) {
      add({ rule: 'compose', severity: 'error', service, message: 'every service needs an image' });
    } else {
      issues.push(...imageIssues(definition['image'], service));
    }

    // Compose reads "true" and yes as true as well.
    if (definition['privileged'] !== undefined && definition['privileged'] !== false) {
      add({ rule: 'privileged', severity: 'error', service, message: 'privileged containers are not allowed' });
    }

    for (const message of suggestionProblems(definition)) {
      add({ rule: 'resources', severity: 'error', service, message });
    }

    for (const [key, own] of Object.entries(OWN_NAMESPACES)) {
      const value = definition[key];

      if (value === undefined || value === null || own.includes(String(value))) continue;

      const neighbour = /^service:(.+)$/.exec(String(value))?.[1];

      if (['ipc', 'network_mode', 'pid'].includes(key) && neighbour !== undefined && Object.hasOwn(services, neighbour))
        continue;

      add(
        key === 'network_mode'
          ? {
              rule: 'host-network',
              severity: 'error',
              service,
              message: `network_mode ${String(value)} is not allowed`,
            }
          : { rule: 'host-namespace', severity: 'error', service, message: `${key}: ${String(value)} is not allowed` },
      );
    }

    const capabilities = strings(definition['cap_add']).map((cap) => cap.toUpperCase().replace(/^CAP_/, ''));

    if (capabilities.some((cap) => !SAFE_CAPABILITIES.has(cap)) && !waived('capabilities', service)) {
      add({
        rule: 'capabilities',
        severity: 'error',
        service,
        message: `capabilities ${capabilities.filter((cap) => !SAFE_CAPABILITIES.has(cap)).join(', ')} need an exception`,
      });
    }

    if (
      strings(definition['security_opt']).some((opt) => !NO_NEW_PRIVILEGES.test(opt)) &&
      !waived('capabilities', service)
    ) {
      add({
        rule: 'capabilities',
        severity: 'error',
        service,
        message: 'security options other than no-new-privileges need an exception',
      });
    }

    const deploy = record(definition['deploy']) ?? {};
    const reservations = record(record(deploy['resources'])?.['reservations']) ?? {};

    for (const key of Object.keys(deploy)) {
      if (!ALLOWED_DEPLOY_KEYS.has(key) && !key.startsWith('x-')) {
        add({ rule: 'compose', severity: 'error', service, message: `deploy.${key} is not supported` });
      }
    }

    if (
      (definition['devices'] !== undefined ||
        definition['device_cgroup_rules'] !== undefined ||
        reservations['devices'] !== undefined ||
        reservations['generic_resources'] !== undefined) &&
      !waived('devices', service)
    ) {
      add({ rule: 'devices', severity: 'error', service, message: 'host devices need an exception' });
    }

    if (definition['runtime'] !== undefined) {
      const runtime = String(definition['runtime']);
      const allowed = runtime === 'runsc' && manifest.requires.host.includes('gvisor');

      if (!allowed && !waived('runtime', service)) {
        add({ rule: 'runtime', severity: 'error', service, message: `runtime ${runtime} is not allowed` });
      }
    }

    for (const volume of Array.isArray(definition['volumes']) ? definition['volumes'] : []) {
      const type = record(volume)?.['type'];

      if (type !== undefined && !ALLOWED_VOLUME_TYPES.has(String(type))) {
        add({ rule: 'volumes', severity: 'error', service, message: `volumes of the type ${String(type)}` });
      }

      const hostPath = hostPathOf(volume);

      if (hostPath !== null) {
        const socket = hostPath === '/var/run/docker.sock' || hostPath === '/run/docker.sock';
        const rule: LintExceptionRule = socket ? 'docker-socket' : 'host-path';

        if (!waived(rule, service)) {
          add({
            rule,
            severity: 'error',
            service,
            message: socket
              ? 'mounting the Docker socket gives full control of the server and needs an exception'
              : `host path ${hostPath} needs an exception (use named volumes)`,
          });
        }
      }

      const named = namedVolumeOf(volume);

      if (named !== null && !(named in topVolumes)) {
        add({ rule: 'volumes', severity: 'error', service, message: `volume ${named} is not declared` });
      }
    }

    if (record(definition['env_file'])) {
      add({ rule: 'env-file', severity: 'error', service, message: 'env_file must be a path or a list' });
    }

    for (const name of passedVariables(definition['environment'])) {
      if (!envKeys.has(name) && composeVariables(name).length === 0) add({ ...undeclared(name), service });
    }

    for (const file of strings(definition['env_file']).concat(
      Array.isArray(definition['env_file'])
        ? definition['env_file'].flatMap((entry) => (record(entry)?.['path'] ? [String(record(entry)?.['path'])] : []))
        : [],
    )) {
      if (file !== '.env' && file !== './.env') {
        add({ rule: 'env-file', severity: 'error', service, message: `env_file ${file}: only .env is written` });
      }
    }

    for (const key of [...labelKeysOf(definition['labels']), ...labelKeysOf(deploy['labels'])]) {
      // Traefik does not care about upper and lower case.
      if (/^(?:io\.decabill|traefik)\./i.test(key)) {
        add({ rule: 'reserved-label', severity: 'error', service, message: `label ${key} is set by Decabill` });
      }
    }

    const serviceNetworks = Array.isArray(definition['networks'])
      ? strings(definition['networks'])
      : Object.keys(record(definition['networks']) ?? {});

    for (const network of serviceNetworks) {
      if (network !== 'default' && !(network in topNetworks)) {
        add({ rule: 'networks', severity: 'error', service, message: `network ${network} is not declared` });
      }
    }

    for (const { key, name } of hostNamesOf(service, definition)) {
      if (RESERVED_HOST_NAME.test(name)) {
        add({
          rule: 'networks',
          severity: 'error',
          service,
          message: `${key} ${name}: names that begin with as- or decabill- are reserved for Decabill`,
        });
      } else if (name.includes('{{')) {
        add({ rule: 'networks', severity: 'error', service, message: `${key} ${name}: templates are not supported` });
      }
    }

    for (const host of extraHostsOf(definition['extra_hosts'])) {
      if (RESERVED_HOST_NAME.test(host)) {
        add({
          rule: 'networks',
          severity: 'error',
          service,
          message: `extra_hosts ${host}: names that begin with as- or decabill- are reserved for Decabill`,
        });
      }
    }

    if (!options.trusted) {
      for (const message of loggingProblems(definition['logging'])) {
        add({ rule: 'logging', severity: 'error', service, message });
      }
    }
  }

  for (const entry of interpolationOutsideAllowedKeys(root)) {
    add({
      rule: 'interpolation',
      severity: 'error',
      ...(entry.service ? { service: entry.service } : {}),
      message: `${entry.path}: variables are only allowed in environment, command, entrypoint, healthcheck and config contents`,
    });
  }

  // Variables: every compose interpolation must be a template env key.
  for (const name of new Set(collectStrings(root).flatMap(composeVariables))) {
    if (!envKeys.has(name)) add(undeclared(name));
  }

  // Manifest references into the compose file.
  const serviceNames = new Set(Object.keys(services));
  const requireService = (service: string, what: string) => {
    if (!serviceNames.has(service))
      add({ rule: 'manifest', severity: 'error', message: `${what}: service ${service} not found` });
  };

  manifest.ports.forEach((port) => requireService(port.service, `port ${port.name}`));
  manifest.http.forEach((entry) => requireService(entry.service, `http ${entry.name}`));
  manifest.updates.steps.forEach((step) => requireService(step.service, `update step ${step.name}`));
  manifest.networks.services?.forEach((service) => requireService(service, 'networks.services'));

  for (const dependency of manifest.dependencies) {
    dependency.bundled?.services.forEach((service) => requireService(service, `dependency ${dependency.name}`));
    dependency.bundled?.volumes.forEach((volume) => {
      if (!(volume in topVolumes)) {
        add({
          rule: 'manifest',
          severity: 'error',
          message: `dependency ${dependency.name}: volume ${volume} not found`,
        });
      }
    });
  }

  if (manifest.exceptions.length > 0 && !options.trusted) {
    add({
      rule: 'exceptions',
      severity: 'warning',
      message: 'lint exceptions only apply to trusted repositories and were ignored',
    });
  }

  // Expressions of the manifest.
  const scope: ExpressionScope = {
    envKeys,
    http: new Set(manifest.http.map((entry) => entry.name)),
    ports: new Set(manifest.ports.map((port) => port.name)),
    services: serviceNames,
    dependencies: new Map(manifest.dependencies.map((entry) => [entry.name, new Set(Object.keys(entry.provides))])),
  };

  for (const entry of manifest.env) {
    for (const text of [entry.value, entry.default].filter((value): value is string => value !== undefined)) {
      for (const problem of checkExpressions(text, scope)) {
        add({ rule: 'expression', severity: 'error', message: `${entry.key}: ${problem}` });
      }
    }

    if (entry.when && !envKeys.has(entry.when.key)) {
      add({ rule: 'expression', severity: 'error', message: `${entry.key}: when refers to unknown ${entry.when.key}` });
    }
  }

  for (const output of manifest.outputs) {
    for (const problem of checkExpressions(output.value, scope)) {
      add({ rule: 'expression', severity: 'error', message: `output ${output.key}: ${problem}` });
    }
  }

  for (const dependency of manifest.dependencies) {
    for (const [key, provided] of Object.entries(dependency.provides)) {
      if (provided.bundled !== undefined) {
        for (const problem of checkExpressions(provided.bundled, scope)) {
          add({ rule: 'expression', severity: 'error', message: `dependency ${dependency.name}.${key}: ${problem}` });
        }
      }

      if (provided.app !== undefined) {
        for (const problem of checkExpressions(provided.app, { ...scope, appOutputs: true })) {
          add({ rule: 'expression', severity: 'error', message: `dependency ${dependency.name}.${key}: ${problem}` });
        }
      }
    }
  }

  return issues;
}

/**
 * Lints the raw compose text of a version (parse errors become a lint error). `composeSwarmYaml` is the optional
 * `compose.swarm.yaml`: it has to pass the same rules, and the ones of a swarm.
 */
export function lintTemplateVersion(
  composeYaml: string,
  manifest: TemplateManifest,
  options: LintOptions & { license: string; composeSwarmYaml?: string | null },
): LintIssue[] {
  const issues: LintIssue[] = [];

  if (!ALLOWED_LICENSES.has(options.license)) {
    issues.push({
      rule: 'license',
      severity: 'error',
      message: `licence ${options.license} is not an accepted OSI-approved licence`,
    });
  }

  const read = (text: string, file: string): unknown => {
    try {
      return parseYamlDocument(text, file, APP_STORE_LIMITS.composeBytes);
    } catch (error) {
      issues.push({
        rule: 'compose',
        severity: 'error',
        message: error instanceof TemplateFormatError ? error.message : `${file} could not be read`,
      });

      return undefined;
    }
  };
  const compose = read(composeYaml, 'compose.yaml');

  if (compose !== undefined) issues.push(...lintCompose(compose, manifest, options));

  const swarm = templateTargets(manifest).includes('swarm');
  const file = options.composeSwarmYaml;

  if (file && !swarm) {
    issues.push({ rule: 'swarm', severity: 'error', message: 'compose.swarm.yaml needs swarm in the targets' });
  }

  if (!swarm) return issues;

  const stack = file ? read(file, 'compose.swarm.yaml') : compose;

  if (stack === undefined) return issues;

  if (file) {
    issues.push(
      ...lintCompose(stack, manifest, options).map((issue) => ({
        ...issue,
        message: `compose.swarm.yaml: ${issue.message}`,
      })),
    );
  }

  return issues.concat(
    lintSwarmCompose(stack, manifest, options.role).map((problem) => ({
      rule: 'swarm',
      severity: 'error' as const,
      ...problem,
    })),
  );
}

/** True when no issue is an error. */
export function isInstallable(issues: readonly LintIssue[]): boolean {
  return !issues.some((issue) => issue.severity === 'error');
}
