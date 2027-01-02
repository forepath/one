import { type SwarmHostStatus, type SwarmObservation } from '../../types/swarm-state.types';
import { type SwarmNodeFactsRecord, type SwarmPublishedPort } from '../../types/swarms.types';
import { parseNdjson } from '../docker/docker-output.utils';
import { record, text } from '../json.utils';

import { swarmSections } from './swarm-sections.utils';
import { parsePorts } from './swarm-services.utils';

function textMap(value: unknown): Record<string, string> {
  return Object.fromEntries(Object.entries(record(value)).map(([key, entry]) => [key, text(entry)]));
}

function nodeFacts(node: Record<string, unknown>): SwarmNodeFactsRecord {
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

  const lines = (name: string): string[] =>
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

/**
 * Stable name of a container for charts and alert rules: tasks of a swarm lose their random part (`shop_web.1`,
 * global services `shop_web`).
 */
export function stableContainerName(name: string): string {
  const match = /^(.+?)\.(\d+|[a-z0-9]{25})\.[a-z0-9]{25}$/.exec(name);

  if (!match) return name;

  return /^\d+$/.test(match[2] as string) ? `${match[1]}.${match[2]}` : (match[1] as string);
}
