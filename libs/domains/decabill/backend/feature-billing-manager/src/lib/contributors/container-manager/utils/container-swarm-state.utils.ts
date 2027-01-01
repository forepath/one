/** Parses what the swarm scripts print and derives node reasons, warnings and the address pool (pure). */
import {
  isFormerManager,
  SWARM_DATA_PORT,
  SWARM_GOSSIP_PORT,
  SWARM_MANAGEMENT_PORT,
  type SwarmAvailability,
  type SwarmNodeReason,
  type SwarmNodeState,
  type SwarmRole,
  type SwarmState,
  type SwarmWarning,
} from '../constants/container-swarm.constants';
import type { SwarmServiceDto, SwarmServicePortDto, SwarmServiceTaskDto } from '../dto/container-swarm.dto';
import type { SwarmNodeFactsRecord } from '../entities/container-swarm-node.entity';
import type { SwarmPublishedPort } from '../entities/container-swarm.entity';

import { isSystemPath } from './container-compose-storage.utils';
import { parseNdjson } from './container-manager-resources.utils';
import { serviceStorage, volumeIdOfPath } from './container-swarm-volume-plan.utils';

type Json = Record<string, unknown>;

function record(value: unknown): Json {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : {};
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Splits `@@name` sections. */
export function swarmSections(raw: string): Record<string, string> {
  const sections: Record<string, string> = {};
  let current = '';

  for (const line of raw.replace(/\r\n/g, '\n').split('\n')) {
    const marker = /^@@([a-z]+)$/.exec(line.trim());

    if (marker) {
      current = marker[1] as string;
      sections[current] = '';
    } else if (current) {
      sections[current] += `${line}\n`;
    }
  }

  return sections;
}

// ---- probe of one server ----

export interface SwarmProbe {
  /** `inactive`, `active`, `pending`, `locked`, `error`. */
  localState: string;
  nodeId: string | null;
  nodeAddress: string | null;
  clusterId: string | null;
  isManager: boolean;
  /** Decabill id of the swarm the host was put into, and the node id it got there. */
  marker: string | null;
  markerNodeId: string | null;
  firewallBackend: string | null;
  liveRestore: boolean;
  /** Ranges in use on the host: routes and local Docker networks. */
  cidrs: string[];
  /** Swarm ports something else listens on. */
  busyPorts: number[];
}

export function parseSwarmProbe(raw: string): SwarmProbe {
  const sections = swarmSections(raw);
  const info = parseNdjson(sections['info'])[0] ?? {};
  const swarm = record(info['Swarm']);
  const localState = text(swarm['LocalNodeState']) || 'inactive';
  const [marker, markerNodeId] = (sections['marker'] ?? '').trim().split(/\s+/);
  const busy = new Set<number>();

  for (const line of (sections['ports'] ?? '').split('\n')) {
    const [protocol, local] = line.trim().split(/\s+/);
    const port = Number(local?.slice(local.lastIndexOf(':') + 1));

    if (
      port === SWARM_GOSSIP_PORT ||
      (protocol === 'tcp' ? port === SWARM_MANAGEMENT_PORT : port === SWARM_DATA_PORT)
    ) {
      busy.add(port);
    }
  }

  return {
    localState,
    nodeId: text(swarm['NodeID']) || null,
    nodeAddress: text(swarm['NodeAddr']) || null,
    clusterId: text(record(swarm['Cluster'])['ID']) || null,
    isManager: swarm['ControlAvailable'] === true,
    marker: marker || null,
    markerNodeId: markerNodeId || null,
    firewallBackend: text(record(info['FirewallBackend'])['Driver']) || null,
    liveRestore: info['LiveRestoreEnabled'] === true,
    cidrs: [
      ...new Set([
        ...(sections['routes'] ?? '').split('\n').map((line) => line.trim()),
        // Networks of a swarm come from its own address pool.
        ...(sections['networks'] ?? '')
          .split('\n')
          .filter((line) => !line.startsWith('swarm '))
          .flatMap((line) => line.trim().split(/\s+/).slice(1)),
      ]),
    ].filter((entry) => /^\d{1,3}(\.\d{1,3}){3}(\/\d{1,2})?$/.test(entry)),
    busyPorts: localState === 'inactive' ? [...busy].sort((a, b) => a - b) : [],
  };
}

/** Whether the host is still in the swarm Decabill put it into (any of them without `swarmId`). */
export function isOwnSwarm(probe: SwarmProbe, swarmId?: string): boolean {
  return (
    probe.localState !== 'inactive' &&
    !!probe.marker &&
    (!swarmId || probe.marker === swarmId) &&
    (!probe.markerNodeId || !probe.nodeId || probe.markerNodeId === probe.nodeId)
  );
}

/** Why a host cannot join (null: it can). */
export function probeProblem(
  probe: SwarmProbe,
  pool: string | null,
): { reason: SwarmNodeReason; error?: string } | null {
  if (probe.localState !== 'inactive') return { reason: 'foreign_swarm' };

  // https://docs.docker.com/engine/network/firewall-nftables/: no overlay networks with the nftables backend.
  if (probe.firewallBackend?.startsWith('nftables')) return { reason: 'nftables_backend' };

  if (probe.liveRestore) return { reason: 'live_restore' };

  if (probe.busyPorts.length > 0) return { reason: 'ports_in_use', error: probe.busyPorts.join(', ') };

  const clash = pool ? probe.cidrs.find((entry) => ipv4Overlap(entry, pool)) : undefined;

  return clash ? { reason: 'address_conflict', error: clash } : null;
}

// ---- address pool ----

function range(cidr: string): [number, number] | null {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?:\/(\d{1,2}))?$/.exec(cidr.trim());

  if (!match) return null;

  const octets = match.slice(1, 5).map(Number);
  const prefix = match[5] === undefined ? 32 : Number(match[5]);

  if (octets.some((octet) => octet > 255) || prefix > 32) return null;

  const size = 2 ** (32 - prefix);
  const value = octets.reduce((sum, octet) => sum * 256 + octet, 0);
  const start = Math.floor(value / size) * size;

  return [start, start + size - 1];
}

export function ipv4Overlap(a: string, b: string): boolean {
  const left = range(a);
  const right = range(b);

  return !!left && !!right && left[0] <= right[1] && right[0] <= left[1];
}

/** First free /16 for the overlay networks of a swarm (256 networks of 254 addresses). */
export function chooseAddressPool(used: readonly string[]): string | null {
  const octets = Array.from({ length: 256 }, (_, index) => (index + 210) % 256);
  const candidates = [
    ...octets.map((octet) => `10.${octet}.0.0/16`),
    ...Array.from({ length: 16 }, (_, index) => `172.${31 - index}.0.0/16`),
  ];

  return candidates.find((candidate) => !used.some((entry) => ipv4Overlap(entry, candidate))) ?? null;
}

// ---- state on a manager ----

export interface SwarmNodeObservation {
  dockerNodeId: string;
  hostname: string;
  address: string;
  role: SwarmRole;
  availability: string;
  ready: boolean;
  leader: boolean;
  /** Has a vote among the managers; Docker takes it away a moment after the role changed. */
  voter: boolean;
  tasks: number;
  /** Everything placement rules can ask for; the labels also pin volumes. */
  facts: SwarmNodeFactsRecord;
}

export interface SwarmObservation {
  nodes: SwarmNodeObservation[];
  ports: SwarmPublishedPort[];
  stacks: string[];
  /** Services with local data (`<stack>_<service>`) that Swarm no longer starts: `max_attempts` is used up. */
  stopped: string[];
  /** Ids of services whose containers Swarm no longer places, although it says they wait. */
  forgotten: string[];
}

export function parseSwarmState(raw: string): SwarmObservation {
  const sections = swarmSections(raw);
  const tasks = new Map(
    (sections['tasks'] ?? '')
      .split('\n')
      .map((line) => line.trim().split(/\s+/))
      .map(([id, count]) => [id ?? '', Number(count) || 0]),
  );
  const ports = new Map<string, SwarmPublishedPort>();

  for (const line of (sections['ports'] ?? '').split('\n')) {
    for (const port of parsePorts(line)) {
      if (port.published)
        ports.set(`${port.protocol}:${port.published}`, { protocol: port.protocol, port: port.published });
    }
  }

  const lines = (name: string) =>
    (sections[name] ?? '')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line && line !== '<no value>');

  return {
    nodes: parseNdjson(sections['nodes']).map((node) => {
      const spec = record(node['Spec']);
      const status = record(node['Status']);
      const manager = record(node['ManagerStatus']);
      const id = text(node['ID']);

      return {
        dockerNodeId: id,
        hostname: text(record(node['Description'])['Hostname']),
        // Managers report 0.0.0.0 for themselves on some versions; their manager address is right.
        address: text(manager['Addr']).replace(/:\d+$/, '') || text(status['Addr']),
        role: spec['Role'] === 'manager' ? 'manager' : 'worker',
        availability: text(spec['Availability']) || 'active',
        ready:
          text(status['State']) === 'ready' && (!manager['Reachability'] || manager['Reachability'] === 'reachable'),
        leader: manager['Leader'] === true,
        voter: !!text(manager['Addr']) || !!text(manager['Reachability']),
        tasks: tasks.get(id) ?? 0,
        facts: nodeFacts(node),
      };
    }),
    ports: [...ports.values()].sort((a, b) => a.port - b.port || a.protocol.localeCompare(b.protocol)),
    stacks: lines('stacks'),
    stopped: lines('stopped'),
    forgotten: lines('forgotten'),
  };
}

function textMap(value: unknown): Record<string, string> {
  return Object.fromEntries(Object.entries(record(value)).map(([key, entry]) => [key, text(entry)]));
}

function nodeFacts(node: Json): SwarmNodeFactsRecord {
  const description = record(node['Description']);
  const platform = record(description['Platform']);

  return {
    hostname: text(description['Hostname']),
    os: text(platform['OS']),
    arch: text(platform['Architecture']),
    labels: textMap(record(node['Spec'])['Labels']),
    engineLabels: textMap(record(description['Engine'])['Labels']),
  };
}

function parsePorts(raw: unknown): SwarmServicePortDto[] {
  let list = raw;

  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw.trim() || 'null');
    } catch {
      list = null;
    }
  }

  return (Array.isArray(list) ? list : []).map((entry) => {
    const port = record(entry);

    return {
      protocol: port['Protocol'] === 'udp' ? 'udp' : 'tcp',
      target: Number(port['TargetPort']) || 0,
      published: Number(port['PublishedPort']) || null,
    };
  });
}

// ---- services ----

/** `docker service ps` names tasks `<service>.<slot>` (replicated) or `<service>.<node id>` (global). */
export function parseSwarmServices(raw: string): SwarmServiceDto[] {
  const sections = swarmSections(raw);
  const nodeIds = new Map<string, string[]>();

  for (const node of parseNdjson(sections['nodes'])) {
    const hostname = text(node['Hostname']);

    nodeIds.set(hostname, [...(nodeIds.get(hostname) ?? []), text(node['ID'])]);
  }

  const tasksByService = new Map<string, SwarmServiceTaskDto[]>();

  for (const task of parseNdjson(sections['tasks'])) {
    const name = text(task['Name']).replace(/^\s*\\_\s*/, '');
    const service = name.replace(/\.[^.]+$/, '');
    const node = text(task['Node']);
    const ids = nodeIds.get(node) ?? [];
    const state = text(task['CurrentState']);

    tasksByService.set(service, [
      ...(tasksByService.get(service) ?? []),
      {
        id: text(task['ID']),
        name,
        node,
        // Several servers may share a host name: then the id stays open.
        dockerNodeId: ids.length === 1 ? (ids[0] as string) : null,
        state: state.split(' ')[0]?.toLowerCase() || 'unknown',
        since: state.split(' ').slice(1).join(' '),
        desiredState: text(task['DesiredState']).toLowerCase(),
        error: text(task['Error']) || null,
      },
    ]);
  }

  return parseNdjson(sections['services'])
    .map((service): SwarmServiceDto => {
      const spec = record(service['Spec']);
      const template = record(spec['TaskTemplate']);
      const limits = record(record(template['Resources'])['Limits']);
      const mode = record(spec['Mode']);
      const replicated = record(mode['Replicated']);
      const name = text(spec['Name']);
      const all = tasksByService.get(name) ?? [];
      const current = all.filter((task) => task.desiredState === 'running');
      const isReplicated = mode['Replicated'] !== undefined;

      return {
        id: text(service['ID']),
        name,
        stack: text(record(spec['Labels'])['com.docker.stack.namespace']) || null,
        image: text(record(template['ContainerSpec'])['Image']).split('@')[0] ?? '',
        mode: isReplicated ? 'replicated' : mode['Global'] !== undefined ? 'global' : 'job',
        replicas: isReplicated ? Number(replicated['Replicas'] ?? 0) : current.length,
        running: current.filter((task) => task.state === 'running').length,
        ports: parsePorts(record(service['Endpoint'])['Ports']),
        limits: {
          cpus: Number(limits['NanoCPUs']) ? Number(limits['NanoCPUs']) / 1e9 : null,
          memoryBytes: Number(limits['MemoryBytes']) || null,
          pids: Number(limits['Pids']) || null,
        },
        // Running tasks plus the last failures, newest first as Docker lists them.
        unprotected: serviceStorage(spec, isSystemPath, volumeIdOfPath).open,
        tasks: [...current, ...all.filter((task) => task.desiredState !== 'running' && task.error).slice(0, 5)],
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

// ---- warnings ----

export interface SwarmNodeFacts {
  role: SwarmRole;
  state: SwarmNodeState;
  availability: SwarmAvailability;
  reason?: SwarmNodeReason | null;
  /** The service ends (cancelled). */
  ending: boolean;
}

/** Managers that have to answer so the swarm can be changed. */
export function managerMajority(managers: number): number {
  return Math.floor(managers / 2) + 1;
}

/**
 * Whether the managers can still decide once `id` has no vote any more. Only those count as present that are certain:
 * they answer and are to stay managers.
 */
export function keepsMajority(managers: ReadonlyArray<{ id: string; certain: boolean }>, id: string): boolean {
  const others = managers.filter((entry) => entry.id !== id);

  return others.length > 0 && others.filter((entry) => entry.certain).length >= managerMajority(others.length);
}

export function swarmWarnings(nodes: readonly SwarmNodeFacts[], state?: SwarmState): SwarmWarning[] {
  const staying = nodes.filter((node) => node.state !== 'leaving');
  const managers = staying.filter((node) => node.role === 'manager');
  // Managers from before a recovery have no vote until they have joined again.
  const rejoining = managers.some(isFormer);
  const joined = managers.filter((node) => !isFormer(node) && (node.state === 'ready' || node.state === 'unreachable'));
  const ready = joined.filter((node) => node.state === 'ready').length;
  const warnings: SwarmWarning[] = [];

  // Advice about the number of managers comes once there is a swarm again that could follow it.
  if (state === 'unreachable') return [nodes.some(isWithoutMajority) ? 'majority_lost' : 'no_manager'];

  if (state === 'recovering') return [];

  // Their number is settled once they are back.
  if (rejoining) warnings.push('managers_rejoining');
  else if (staying.length > 1 && managers.length === 1) warnings.push('single_manager');
  else if (managers.length > 0 && managers.length % 2 === 0) warnings.push('even_managers');

  if (joined.length > 0 && ready < managerMajority(joined.length)) warnings.push('majority_lost');
  else if (joined.length > 2 && ready === managerMajority(joined.length)) warnings.push('majority_at_risk');

  if (managers.length > 0 && managers.every((node) => node.ending) && staying.some((node) => !node.ending)) {
    warnings.push('last_manager_ending');
  }

  return warnings;
}

function isFormer({ reason }: SwarmNodeFacts): boolean {
  return isFormerManager({ reason: reason ?? null });
}

function isWithoutMajority(node: SwarmNodeFacts): boolean {
  return node.reason === 'no_majority';
}

// ---- recovery ----

/** What the host of a node says about its swarm, also while the managers have no majority. */
export interface SwarmHostStatus {
  /** In the swarm Decabill put it into. */
  own: boolean;
  nodeId: string | null;
  isManager: boolean;
  /** It reaches a leader: the swarm works. */
  hasLeader: boolean;
  /** Docker ids of the managers it knows, itself included. */
  managers: string[];
}

export function parseSwarmHostStatus(raw: string, swarmId: string): SwarmHostStatus {
  const sections = swarmSections(raw);
  const swarm = record(parseNdjson(sections['swarm'])[0]);
  const [marker, markerNodeId] = (sections['marker'] ?? '').trim().split(/\s+/);
  const nodeId = text(swarm['NodeID']) || null;
  const isManager = swarm['ControlAvailable'] === true;
  const remote = Array.isArray(swarm['RemoteManagers']) ? swarm['RemoteManagers'] : [];

  return {
    own:
      !!nodeId &&
      text(swarm['LocalNodeState']) !== 'inactive' &&
      marker === swarmId &&
      (!markerNodeId || markerNodeId === nodeId),
    nodeId,
    isManager,
    hasLeader: isManager && (sections['leader'] ?? '').trim() === 'yes',
    managers: [
      ...new Set([
        ...remote.map((entry) => text(record(entry)['NodeID'])).filter(Boolean),
        ...(isManager && nodeId ? [nodeId] : []),
      ]),
    ],
  };
}

/** Why a swarm cannot be recovered (now). */
export const SWARM_RECOVERY_REFUSALS = [
  /** A manager reaches a leader: the swarm works or comes back by itself. */
  'working',
  /** Enough managers answer to elect a leader on their own. */
  'enough_managers',
  /** No manager answers that could start the swarm again. */
  'no_manager',
  /** The server that was chosen is doing it. */
  'recovering',
] as const;
export type SwarmRecoveryRefusal = (typeof SWARM_RECOVERY_REFUSALS)[number];

/**
 * Judges what the hosts say right now. `recorded`: Docker ids of the managers Decabill knows. Docker may count others
 * too, e.g. a server that was made a worker and switched off before Docker had taken its vote.
 */
export function recoveryRefusal(
  statuses: readonly SwarmHostStatus[],
  recorded: readonly string[],
): SwarmRecoveryRefusal | null {
  const answering = statuses.filter((status) => status.own && status.isManager);

  if (answering.length === 0) return 'no_manager';

  if (answering.some((status) => status.hasLeader)) return 'working';

  const known = new Set([...recorded, ...answering.flatMap((status) => status.managers)]);

  // A single manager without a leader waits for a vote nobody gives any more.
  return answering.length > 1 && answering.length >= managerMajority(known.size) ? 'enough_managers' : null;
}

/** Number of managers Docker recommends for a number of nodes: odd, at most 5. */
export function recommendedManagers(nodes: number): number {
  return nodes >= 7 ? 5 : nodes >= 3 ? 3 : 1;
}

/**
 * Stable name of a container for charts and alert rules: tasks of a swarm lose their random part (`shop_web.1`,
 * global services `shop_web`).
 */
export function stableContainerName(name: string): string {
  const match = /^(.+?)\.(\d+|[a-z0-9]{25})\.[a-z0-9]{25}$/.exec(name);

  if (!match) return name;

  return /^\d+$/.test(match[2] as string) ? `${match[1]}.${match[2]}` : (match[1] as string);
}
