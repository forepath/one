/**
 * Reads and changes parts of a compose file without losing comments or the order of its keys: resource limits, the
 * MTU of overlay networks, published ports and what a swarm ignores (pure; exported for tests).
 */
import { type Document, isMap, isScalar, type Pair, YAMLMap } from 'yaml';

import {
  COMPOSE_FILE_MAX_BYTES,
  ComposeDocumentError,
  ComposeTooComplexError,
  ComposeTooLargeError,
  parseComposeDocument,
  readComposeYaml,
} from './container-yaml.utils';

export { ComposeDocumentError };

/** Limits of one container of a service; null: no limit. */
export interface ContainerLimits {
  cpus: number | null;
  memoryBytes: number | null;
  pids: number | null;
}

export interface ComposeServiceLimits extends ContainerLimits {
  service: string;
  /** Containers the service runs (1 without a number in the file). */
  replicas: number;
  /** A value uses a variable or cannot be read: change it in the file. */
  dynamic: boolean;
}

export type ComposeLimitsInput = Record<string, ContainerLimits>;

const MIB = 1024 * 1024;

export const MIN_MEMORY_LIMIT_BYTES = 6 * MIB;
/** More than any real project has; lists count per service and option, with references resolved. */
const MAX_SERVICES = 200;
const MAX_LIST_ENTRIES = 1_000;
const MAX_SERVICE_NAME_LENGTH = 128;
/** The file for the swarm may repeat what the customer wrote once. */
const MAX_DEPLOY_FILE_BYTES = 512 * 1024;
const OVERLAY_MTU_OPTION = 'com.docker.network.driver.mtu';

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function resolved(text: string, maxBytes?: number): Record<string, unknown> {
  const root = record(readComposeYaml(text, maxBytes));
  const services = Object.entries(record(root['services']));

  if (services.length > MAX_SERVICES) {
    throw new ComposeTooComplexError(`The compose file has more than ${MAX_SERVICES} services`);
  }

  for (const [name, service] of services) {
    if (name.length > MAX_SERVICE_NAME_LENGTH) throw new ComposeDocumentError('A service name is too long');

    if (Object.values(record(service)).some((value) => Array.isArray(value) && value.length > MAX_LIST_ENTRIES)) {
      throw new ComposeTooComplexError(`The service ${name} has a list with more than ${MAX_LIST_ENTRIES} entries`);
    }
  }

  return root;
}

function editable(text: string, maxBytes?: number): Document {
  const document = parseComposeDocument(text, maxBytes);

  if (!isMap(document.contents)) throw new ComposeDocumentError('The compose file is not valid YAML');

  return document;
}

/** Compose sizes (`512M`, `1.5gb`, `1073741824`): binary units, as Docker reads them. Null when unreadable. */
export function parseComposeBytes(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null;

  if (typeof value !== 'string') return null;

  const match = /^(\d+(?:\.\d+)?)\s*(b|k|kb|kib|m|mb|mib|g|gb|gib|t|tb|tib)?$/i.exec(value.trim());

  if (!match) return null;

  const power = ['b', 'k', 'm', 'g', 't'].indexOf((match[2] ?? 'b').toLowerCase()[0] as string);

  return Math.round(Number.parseFloat(match[1] as string) * 1024 ** power) || null;
}

/** Bytes as compose size: whole MiB as `512M`, whole GiB as `2G`. */
export function formatComposeBytes(bytes: number): string {
  const mib = Math.max(1, Math.round(bytes / MIB));

  return mib % 1024 === 0 ? `${mib / 1024}G` : `${mib}M`;
}

function positive(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value.trim() || NaN) : NaN;

  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/** `deploy.resources.limits` of every service; the older `mem_limit`, `cpus` and `pids_limit` count too. */
export function readComposeLimits(text: string): ComposeServiceLimits[] {
  return Object.entries(record(resolved(text)['services'])).map(([service, raw]) => {
    const definition = record(raw);
    const deploy = record(definition['deploy']);
    const limits = record(record(deploy['resources'])['limits']);
    const cpus = limits['cpus'] ?? definition['cpus'];
    const memory = limits['memory'] ?? definition['mem_limit'];
    const pids = limits['pids'] ?? definition['pids_limit'];
    const replicas = deploy['replicas'] ?? definition['scale'];
    const result = {
      service,
      cpus: positive(cpus),
      memoryBytes: parseComposeBytes(memory),
      pids: positive(pids),
      replicas: Math.max(0, Math.trunc(Number(replicas ?? 1))) || (replicas === 0 ? 0 : 1),
    };
    const unread = (value: unknown, parsed: number | null) =>
      value !== undefined && value !== null && parsed === null && !['0', '-1'].includes(String(value).trim());

    return {
      ...result,
      dynamic: unread(cpus, result.cpus) || unread(memory, result.memoryBytes) || unread(pids, result.pids),
    };
  });
}

/** Checks limits a user typed; the message is customer-safe. */
export function validateLimits(limits: ContainerLimits): string | null {
  if (limits.cpus !== null && !(limits.cpus >= 0.01 && limits.cpus <= 1024)) {
    return 'The CPU limit must be between 0.01 and 1024';
  }

  if (
    limits.memoryBytes !== null &&
    !(Number.isInteger(limits.memoryBytes) && limits.memoryBytes >= MIN_MEMORY_LIMIT_BYTES)
  ) {
    return 'The memory limit must be at least 6 MiB';
  }

  if (limits.pids !== null && !(Number.isInteger(limits.pids) && limits.pids >= 1 && limits.pids <= 4_194_304)) {
    return 'The process limit must be between 1 and 4194304';
  }

  return null;
}

/**
 * Writes limits as `deploy.resources.limits` (understood by Compose and by swarms). Services that are not named stay
 * as they are; the older per-service keys of a changed service are dropped, Docker refuses both at once.
 */
export function writeComposeLimits(text: string, input: ComposeLimitsInput): string {
  const document = editable(text);
  const services = record(resolved(text)['services']);

  for (const [name, limits] of Object.entries(input)) {
    if (name.length > MAX_SERVICE_NAME_LENGTH) throw new ComposeDocumentError('A service name is too long');

    const node = document.getIn(['services', name]);

    if (!isMap(node)) {
      throw new ComposeDocumentError(
        name in services
          ? `The service ${name} is defined by a YAML reference: change its limits in the file`
          : `The compose file has no service ${name}`,
      );
    }

    // `deploy` that comes from a merged block would be replaced by the new one: copy it first.
    if (!node.has('deploy') && record(services[name])['deploy']) {
      node.set('deploy', document.createNode(record(services[name])['deploy']));
    }

    for (const legacy of ['mem_limit', 'cpus', 'pids_limit']) node.delete(legacy);

    const path = ['services', name, 'deploy', 'resources', 'limits'];
    const wanted: Array<[string, unknown]> = [
      ['cpus', limits.cpus === null ? null : String(limits.cpus)],
      ['memory', limits.memoryBytes === null ? null : formatComposeBytes(limits.memoryBytes)],
      ['pids', limits.pids],
    ];

    for (const parent of [path.slice(0, 3), path.slice(0, 4), path]) {
      const current = document.getIn(parent, true);

      if (current !== undefined && !isMap(current) && !(isScalar(current) && current.value === null)) {
        throw new ComposeDocumentError(`The limits of ${name} use a YAML reference: change them in the file`);
      }
    }

    for (const [key, value] of wanted) {
      if (value === null) {
        if (isMap(document.getIn(path))) document.deleteIn([...path, key]);
      } else {
        ensureMaps(document, path);
        document.setIn([...path, key], value);
      }
    }

    // Empty maps left behind (`deploy: {}`) go again.
    for (let depth = path.length; depth > 2; depth -= 1) {
      const current = document.getIn(path.slice(0, depth));

      if (isMap(current) && current.items.length === 0) document.deleteIn(path.slice(0, depth));
      else if (current !== undefined) break;
    }
  }

  const result = document.toString({ lineWidth: 0 });

  if (Buffer.byteLength(result) > COMPOSE_FILE_MAX_BYTES) throw new ComposeTooLargeError();

  return result;
}

function ensureMaps(document: Document, path: string[]): void {
  for (let depth = 1; depth <= path.length; depth += 1) {
    if (!isMap(document.getIn(path.slice(0, depth)))) document.setIn(path.slice(0, depth), new YAMLMap());
  }
}

/**
 * Compose file as it is sent to a swarm: overlay networks of the stack get the MTU option that fits through
 * Interconnect (Docker assumes 1500 bytes). The stored file stays as the customer wrote it.
 */
export function withOverlayMtu(text: string, mtu: number, maxBytes?: number): string {
  const document = editable(text, maxBytes);
  const root = resolved(text, maxBytes);
  const networks = record(root['networks']);
  const names = new Set(Object.keys(networks));

  // Services without networks share `default`, which does not have to be declared.
  if (
    !names.has('default') &&
    Object.values(record(root['services'])).some((service) => record(service)['networks'] === undefined)
  ) {
    names.add('default');
  }

  let node = document.get('networks', true) as unknown;

  if (!isMap(node)) {
    // Missing, empty or a reference as a whole.
    node = document.createNode(networks);
    document.set('networks', node);
  }

  const map = node as YAMLMap;
  const pairs = new Map(map.items.map((pair) => [isScalar(pair.key) ? String(pair.key.value ?? '') : '', pair]));

  for (const name of names) {
    const definition = record(networks[name]);
    const driver = definition['driver'] ?? 'overlay';

    if (definition['external'] || driver !== 'overlay' || OVERLAY_MTU_OPTION in record(definition['driver_opts'])) {
      continue;
    }

    const pair = pairs.get(name);
    const options = { ...record(definition['driver_opts']), [OVERLAY_MTU_OPTION]: String(mtu) };

    if (isMap(pair?.value)) {
      // Changed in place: other parts of the file may refer to it.
      const own = pair.value.get('driver_opts', true);

      pair.value.set('driver', 'overlay');

      if (isMap(own)) own.set(OVERLAY_MTU_OPTION, String(mtu));
      else pair.value.set('driver_opts', document.createNode(options));
    } else {
      const value = document.createNode({ ...definition, driver: 'overlay', driver_opts: options });

      if (pair) pair.value = value;
      else map.items.push(document.createPair(name, value) as Pair);
    }
  }

  const result = document.toString({ lineWidth: 0 });

  if (Buffer.byteLength(result) > MAX_DEPLOY_FILE_BYTES) throw new ComposeTooComplexError();

  return result;
}

/** Published ports `from` to `to` of one protocol. */
export interface PublishedPortRange {
  protocol: 'tcp' | 'udp';
  from: number;
  to: number;
}

/** More published ports than a swarm may have (counted without expanding ranges). */
export class TooManyPortsError extends ComposeDocumentError {}

/** Longest port entry worth reading (`[<IPv6>]:65535-65535:65535-65535/tcp`). */
const MAX_PORT_ENTRY_LENGTH = 100;

/**
 * Ports the services publish, as sorted ranges that do not overlap. Entries with variables are skipped. Stops with
 * {@link TooManyPortsError} as soon as the entries add up to more than `limit` ports.
 */
export function publishedComposePorts(text: string, limit = Number.POSITIVE_INFINITY): PublishedPortRange[] {
  const ranges: PublishedPortRange[] = [];
  let total = 0;
  const add = (from: number, to: number, protocol: string) => {
    if (!(Number.isInteger(from) && Number.isInteger(to) && from >= 1 && to <= 65535 && to >= from)) return;

    total += to - from + 1;

    if (total > limit) throw new TooManyPortsError(`At most ${limit} published ports are allowed`);

    ranges.push({ protocol: protocol === 'udp' ? 'udp' : 'tcp', from, to });
  };

  for (const service of Object.values(record(resolved(text)['services']))) {
    const list = record(service)['ports'];

    for (const entry of Array.isArray(list) ? list : []) {
      if (entry && typeof entry === 'object') {
        const published = String(record(entry)['published'] ?? '');

        if (published.length > MAX_PORT_ENTRY_LENGTH) continue;

        const [from, to] = published.split('-').map(Number);

        add(from as number, to ?? (from as number), String(record(entry)['protocol'] ?? 'tcp'));
        continue;
      }

      const value = String(entry).trim();

      if (value.length > MAX_PORT_ENTRY_LENGTH) continue;

      const match = /^(?:\[?[0-9a-f.:]+\]?:)?(\d+)(?:-(\d+))?:\d+(?:-\d+)?(?:\/(tcp|udp))?$/i.exec(value);

      if (match) add(Number(match[1]), Number(match[2] ?? match[1]), (match[3] ?? 'tcp').toLowerCase());
    }
  }

  return mergePortRanges(ranges);
}

/** Sorted by protocol and port; overlapping and adjacent ranges become one. */
export function mergePortRanges(ranges: readonly PublishedPortRange[]): PublishedPortRange[] {
  const merged: PublishedPortRange[] = [];

  for (const range of [...ranges].sort((a, b) => a.protocol.localeCompare(b.protocol) || a.from - b.from)) {
    const last = merged[merged.length - 1];

    if (last && last.protocol === range.protocol && range.from <= last.to + 1) last.to = Math.max(last.to, range.to);
    else merged.push({ ...range });
  }

  return merged;
}

export function countPorts(ranges: readonly PublishedPortRange[]): number {
  return ranges.reduce((sum, range) => sum + range.to - range.from + 1, 0);
}

/** First port of merged ranges that a claim (without protocol: both) uses too; binary search. */
export function firstSharedPort(
  merged: readonly PublishedPortRange[],
  claim: { protocol?: 'tcp' | 'udp'; from: number; to: number },
): { protocol: 'tcp' | 'udp'; port: number } | null {
  for (const protocol of claim.protocol ? [claim.protocol] : (['tcp', 'udp'] as const)) {
    let low = 0;
    let high = merged.length;

    // First range that is not completely before the claim (tcp sorts before udp).
    while (low < high) {
      const middle = (low + high) >> 1;
      const range = merged[middle] as PublishedPortRange;

      if (range.protocol < protocol || (range.protocol === protocol && range.to < claim.from)) low = middle + 1;
      else high = middle;
    }

    const found = merged[low];

    if (found && found.protocol === protocol && found.from <= claim.to) {
      return { protocol, port: Math.max(found.from, claim.from) };
    }
  }

  return null;
}

/**
 * What Docker ignores or cannot do in a swarm (`build`, `container_name`, …) and what services with local data should
 * know: `stop_first` (never two containers at once), `short_grace` (little time to stop), `unlocked_volume` (pinned,
 * but its driver cannot be locked on the server).
 */
export interface StackHint {
  code: 'ignored_option' | 'build_unsupported' | 'stop_first' | 'short_grace' | 'unlocked_volume';
  service: string;
  value: string;
}

const IGNORED_IN_SWARM = [
  'container_name',
  'restart',
  'depends_on',
  'network_mode',
  'links',
  'privileged',
  'devices',
  'security_opt',
  'userns_mode',
  'cgroup_parent',
  'mem_limit',
  'cpus',
  'pids_limit',
];

/** Enough to see what is wrong; the response stays small whatever the file repeats. */
export const MAX_HINTS = 200;

/** At most {@link MAX_HINTS} hints, each of them once. */
export function stackHints(text: string): StackHint[] {
  const hints = new Map<string, StackHint>();

  for (const [service, raw] of Object.entries(record(resolved(text)['services']))) {
    const definition = record(raw);
    const add = (code: StackHint['code'], value: string) =>
      hints.set(JSON.stringify([code, service, value]), { code, service, value });

    if (definition['build'] !== undefined) add('build_unsupported', 'build');

    for (const key of IGNORED_IN_SWARM) {
      if (definition[key] !== undefined) add('ignored_option', key);
    }

    if (hints.size >= MAX_HINTS) break;
  }

  return [...hints.values()].slice(0, MAX_HINTS);
}

const ENV_KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
/** Would change how Docker or the shell itself run; `_dcb_`: values of our own scripts. */
const RESERVED_ENV_KEYS = /^(PATH|IFS|HOME|ENV|BASH_ENV|SHELL|LD_.*|DOCKER_.*|_dcb_.*|_DCB_.*)$/;

/** Variables of an `.env` file as Compose reads them (comments, quotes, `export`). Throws for unusable names. */
export function parseEnvFile(text: string): Array<[string, string]> {
  const values = new Map<string, string>();

  for (const raw of text.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trim().replace(/^export\s+/, '');

    if (!line || line.startsWith('#')) continue;

    const index = line.indexOf('=');
    const key = (index < 0 ? line : line.slice(0, index)).trim();

    if (!ENV_KEY_PATTERN.test(key))
      throw new ComposeDocumentError(`Invalid variable name in .env: ${key.slice(0, 40)}`);

    if (RESERVED_ENV_KEYS.test(key)) throw new ComposeDocumentError(`The variable ${key} cannot be set in .env`);

    if (index < 0) continue;

    values.set(key, envValue(line.slice(index + 1).trim()));
  }

  return [...values];
}

const ENV_ESCAPES: Readonly<Record<string, string>> = { n: '\n', r: '\r', t: '\t', '"': '"', '\\': '\\', $: '$' };

/** Value behind `KEY=` (trimmed). Reads every character once: the text comes from users and may be long. */
function envValue(raw: string): string {
  const quote = raw[0];

  if (quote === '"' || quote === "'") {
    const parts: string[] = [];

    for (let index = 1; index < raw.length; index += 1) {
      const char = raw[index] as string;

      if (char === quote) {
        if (isCommentOrEnd(raw, index + 1)) return parts.join('');

        break;
      }

      if (char !== '\\' || index + 1 >= raw.length) {
        parts.push(char);
        continue;
      }

      const next = raw[index + 1] as string;

      // Only double quotes resolve escapes; behind a backslash no quote ends the value in either.
      parts.push(quote === '"' ? (ENV_ESCAPES[next] ?? char + next) : char + next);
      index += 1;
    }
  }

  for (let index = raw.indexOf('#'); index > 0; index = raw.indexOf('#', index + 1)) {
    if (isSpace(raw[index - 1] as string)) return raw.slice(0, index).trimEnd();
  }

  return raw;
}

function isSpace(char: string): boolean {
  return char.trim() === '';
}

/** Nothing behind the closing quote, or white space and a comment. */
function isCommentOrEnd(raw: string, start: number): boolean {
  let index = start;

  while (index < raw.length && isSpace(raw[index] as string)) index += 1;

  return index >= raw.length || (index > start && raw[index] === '#');
}
