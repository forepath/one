import type { SwarmVolumeKind } from '../../constants/container-swarm-volumes.constants';
import type { ReadMount, StorageProblem } from '../../types/compose-storage.types';
import { record } from '../json.utils';

import { cleanPath, isSystemPath, type Resolve } from './compose-paths.utils';

/** File systems several servers use at the same time. */
const SHARED_TYPES = new Set(['nfs', 'nfs3', 'nfs4', 'cifs', 'smb3', 'ceph', 'glusterfs', 'fuse.glusterfs']);
/** Not data of the application either: memory, images, and volumes of a cluster storage driver. */
const OTHER_MOUNT_TYPES = new Set(['tmpfs', 'npipe', 'image', 'cluster']);

interface MountEntry {
  type: string;
  source: string;
  target: string;
  readOnly: boolean;
}

type Definition =
  | { kind: 'shared' }
  | { kind: Exclude<SwarmVolumeKind, 'bind'>; path: string | null; name: string | null };

function mountEntry(raw: unknown, resolve: Resolve): MountEntry | null {
  const text = (value: unknown): string => (value === undefined || value === null ? '' : resolve(String(value)).trim());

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

/** What a volume of the file is. Unknown drivers and options are not proof of shared storage. */
function volumeDefinition(raw: unknown, key: string, resolve: Resolve): Definition {
  const definition = record(raw);
  const text = (value: unknown): string => (value === undefined || value === null ? '' : resolve(String(value)).trim());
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

export function readMount(
  service: string,
  entry: unknown,
  definitions: Record<string, unknown>,
  resolve: Resolve,
): ReadMount {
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
