import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import type { PlacementNode, SwarmVolumeUser } from '../../types/swarm-volumes.types';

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

interface Grouped {
  users: readonly Pick<SwarmVolumeUser, 'stack' | 'service'>[];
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

/** Volumes per server. */
export function volumeLoad(rows: ReadonlyArray<{ itemId: string | null }>): Map<string, number> {
  const load = new Map<string, number>();

  for (const { itemId } of rows) if (itemId) load.set(itemId, (load.get(itemId) ?? 0) + 1);

  return load;
}
