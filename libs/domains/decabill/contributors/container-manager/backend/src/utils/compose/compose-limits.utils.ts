import { isMap, isScalar } from 'yaml';

import {
  COMPOSE_FILE_MAX_BYTES,
  MAX_SERVICE_NAME_LENGTH,
  MIB,
  MIN_MEMORY_LIMIT_BYTES,
} from '../../constants/compose-files.constants';
import type { ComposeLimitsInput, ComposeServiceLimits, ContainerLimits } from '../../types/compose-files.types';
import { record } from '../json.utils';

import { ComposeDocumentError } from './compose-document-error.utils';
import { editable, ensureMaps, resolved } from './compose-services.utils';
import { ComposeTooLargeError } from './compose-too-large-error.utils';

function positive(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value.trim() || NaN) : NaN;

  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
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
    const unread = (value: unknown, parsed: number | null): boolean =>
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
