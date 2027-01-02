import { isNode, type Document, isAlias, isMap, type Node, visit, type YAMLMap } from 'yaml';

import {
  SWARM_DATA_GRACE_PERIOD,
  SWARM_VOLUME_DIR_LABEL,
  SWARM_VOLUME_ID_LABEL,
} from '../../constants/container-swarm-volumes.constants';
import { type ComposeMount, type ComposeStoragePlan, type ComposeVariables } from '../../types/compose-storage.types';
import { record } from '../json.utils';
import { volumeDirectory, volumeDockerName, volumeConstraint } from '../volumes/volume-names.utils';

import { ComposeDocumentError } from './compose-document-error.utils';
import { list, resolver } from './compose-paths.utils';
import { readService } from './compose-storage.utils';
import { escapeVariables } from './compose-variables.utils';
import { parseComposeDocument, readComposeYaml } from './compose-yaml.utils';

const MOUNT_PROPAGATIONS = new Set(['private', 'rprivate', 'shared', 'rshared', 'slave', 'rslave']);
/** `max_replicas_per_node` and `rollback_config` need this schema. */
const MIN_SCHEMA_MINOR = 8;

/** Every reference written out: a part that is changed for one service must not change others. */
function expandAliases(document: Document): void {
  visit(document, (_key, alias) => {
    if (!isAlias(alias)) return undefined;

    const node = alias.resolve(document) as Node | undefined;

    if (!node || isAlias(node)) throw new ComposeDocumentError('The compose file is not valid YAML');

    return node.clone() as Node;
  });
  visit(document, (_key, node) => {
    if (isNode(node)) delete (node as { anchor?: string }).anchor;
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

function writtenMount(entry: unknown, mount: ComposeMount, id: string): Record<string, unknown> {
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

function volumeEntry(id: string): Record<string, unknown> {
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
