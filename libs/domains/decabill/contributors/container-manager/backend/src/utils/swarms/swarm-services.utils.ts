import type { SwarmServiceDto, SwarmServicePortDto, SwarmServiceTaskDto } from '../../dto/container-swarm.dto';
import { isSystemPath } from '../compose/compose-paths.utils';
import { parseNdjson } from '../docker/docker-output.utils';
import { record, text } from '../json.utils';
import { serviceStorage, volumeIdOfPath } from '../volumes/service-storage.utils';

import { swarmSections } from './swarm-sections.utils';

export function parsePorts(raw: unknown): SwarmServicePortDto[] {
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
