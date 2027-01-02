import { SWARM_DEFAULT_NETWORK } from '@decabill/container-manager-api';

import { COMPOSE_PROJECT_LABEL } from '../../constants/docker-resources.constants';
import type {
  ContainerManagerContainerDto,
  ContainerManagerHostDto,
  ContainerManagerImageDto,
  ContainerManagerMountDto,
  ContainerManagerNetworkDto,
  ContainerManagerPortDto,
  ContainerManagerResourcesResponseDto,
  ContainerManagerResourceStatsDto,
  ContainerManagerSwarmTaskDto,
  ContainerManagerVolumeDto,
} from '../../dto/container-manager.dto';
import type { ContainerOwnerLabelResolver } from '../../types/docker-resources.types';
import { record } from '../json.utils';

import { limitsFromHostConfig } from './container-limits.utils';
import {
  labelsOf,
  parseByteSize,
  parseJsonArray,
  parseNdjson,
  splitResourceSections,
  str,
} from './docker-output.utils';
import { ownerFromLabels } from './docker-owners.utils';
import { buildComposeProjects } from './docker-projects.utils';
import { mapStatsRow } from './docker-stats.utils';

const COMPOSE_SERVICE_LABEL = 'com.docker.compose.service';
/** Labels Docker sets on the containers and networks of a swarm. */
const STACK_LABEL = 'com.docker.stack.namespace';
const SWARM_SERVICE_LABEL = 'com.docker.swarm.service.name';
const SWARM_TASK_LABEL = 'com.docker.swarm.task.name';
/** Networks Docker or the swarm create themselves; they cannot be removed. */
const BUILTIN_NETWORKS = new Set(['bridge', 'host', 'none', 'ingress', 'docker_gwbridge', SWARM_DEFAULT_NETWORK]);

function mapPorts(value: unknown): ContainerManagerPortDto[] {
  const ports: ContainerManagerPortDto[] = [];

  for (const [spec, bindings] of Object.entries(record(value))) {
    const [port, type] = spec.split('/');
    const privatePort = Number.parseInt(port ?? '', 10);

    if (!Number.isFinite(privatePort)) continue;

    const list = Array.isArray(bindings) ? bindings : [];

    if (list.length === 0) {
      ports.push({ privatePort, publicPort: null, type: type ?? 'tcp', ip: null });
      continue;
    }

    for (const binding of list) {
      const hostPort = Number.parseInt(String(record(binding)['HostPort'] ?? ''), 10);

      ports.push({
        privatePort,
        publicPort: Number.isFinite(hostPort) ? hostPort : null,
        type: type ?? 'tcp',
        ip: str(record(binding)['HostIp']),
      });
    }
  }

  return ports.sort((a, b) => a.privatePort - b.privatePort || (a.publicPort ?? 0) - (b.publicPort ?? 0));
}

function mapMounts(value: unknown): ContainerManagerMountDto[] {
  return (Array.isArray(value) ? value : []).map((entry) => {
    const mount = record(entry);

    return {
      type: str(mount['Type']) ?? 'bind',
      name: str(mount['Name']),
      source: str(mount['Source']),
      destination: str(mount['Destination']) ?? '',
      readOnly: mount['RW'] === false,
    };
  });
}

function swarmTask(labels: Record<string, string>): ContainerManagerSwarmTaskDto | null {
  const service = labels[SWARM_SERVICE_LABEL];

  return service ? { stack: labels[STACK_LABEL] ?? null, service, task: labels[SWARM_TASK_LABEL] ?? service } : null;
}

/** Whether the server is in a swarm, and in one of Decabill's (marker: `<swarm id> <node id>`). */
function swarmMembership(
  info: Record<string, unknown>,
  marker: string | undefined,
): ContainerManagerResourcesResponseDto['swarm'] {
  const swarm = record(info['Swarm']);
  const state = str(swarm['LocalNodeState']) ?? 'inactive';

  if (state === 'inactive') return 'none';

  const [swarmId, nodeId] = (marker ?? '').trim().split(/\s+/);

  return swarmId && (!nodeId || nodeId === swarm['NodeID']) ? 'decabill' : 'foreign';
}

function hostTotals(
  host: { cpus: number; memoryBytes: number },
  containers: readonly ContainerManagerContainerDto[],
): ContainerManagerHostDto {
  const running = containers.filter((container) => container.state === 'running');
  const sum = (key: 'cpus' | 'memoryBytes'): number =>
    running.reduce((total, container) => total + (container.limits?.[key] ?? 0), 0);
  const limitedMemoryBytes = sum('memoryBytes');

  return {
    ...host,
    limitedCpus: Math.round(sum('cpus') * 1000) / 1000,
    limitedMemoryBytes,
    unlimitedCount: running.filter((container) => !container.limits?.memoryBytes).length,
    memoryOvercommitted: limitedMemoryBytes > host.memoryBytes,
  };
}

/** Builds the full resource listing from the command output (pure; exported for tests). */
export function buildResourcesResponse(
  raw: string,
  collectedAt: string,
  resolveOwnerLabel?: ContainerOwnerLabelResolver,
): ContainerManagerResourcesResponseDto {
  const sections = splitResourceSections(raw);
  const info = parseNdjson(sections.info)[0] ?? {};
  const host = { cpus: Number(info['NCPU']) || 0, memoryBytes: Number(info['MemTotal']) || 0 };
  const psByName = new Map<string, Record<string, unknown>>();

  for (const row of parseNdjson(sections.ps)) {
    const name = str(row['Names'])?.replace(/^\//, '');

    if (name) psByName.set(name, row);
  }

  const statsByName = new Map<string, ContainerManagerResourceStatsDto>();

  for (const row of parseNdjson(sections.stats)) {
    const name = str(row['Name'])?.replace(/^\//, '');

    if (name) statsByName.set(name, mapStatsRow(row));
  }

  const containers: ContainerManagerContainerDto[] = parseJsonArray(sections.inspect).map((inspected) => {
    const id = str(inspected['Id']) ?? '';
    const name = (str(inspected['Name']) ?? id.slice(0, 12)).replace(/^\//, '');
    const state = record(inspected['State']);
    const config = record(inspected['Config']);
    const labels = labelsOf(config['Labels']);
    const networkSettings = record(inspected['NetworkSettings']);
    const ps = psByName.get(name);

    return {
      id,
      name,
      image: str(config['Image']) ?? str(ps?.['Image']) ?? '',
      imageId: str(inspected['Image']),
      state: str(state['Status']) ?? str(ps?.['State']) ?? '',
      status: str(ps?.['Status']) ?? str(state['Status']) ?? '',
      createdAt: str(inspected['Created']),
      startedAt: str(state['StartedAt']),
      restartCount: typeof inspected['RestartCount'] === 'number' ? inspected['RestartCount'] : 0,
      health: str(record(state['Health'])['Status']),
      composeProject: labels[COMPOSE_PROJECT_LABEL] ?? null,
      composeService: labels[COMPOSE_SERVICE_LABEL] ?? null,
      networks: Object.keys(record(networkSettings['Networks'])).sort(),
      ports: mapPorts(networkSettings['Ports']),
      mounts: mapMounts(inspected['Mounts']),
      stats: statsByName.get(name) ?? null,
      owner: ownerFromLabels(labels, resolveOwnerLabel),
      limits: limitsFromHostConfig(record(inspected['HostConfig']), host),
      swarm: swarmTask(labels),
    };
  });
  const containersByImage = new Map<string, string[]>();

  for (const container of containers) {
    if (!container.imageId) continue;

    containersByImage.set(container.imageId, [...(containersByImage.get(container.imageId) ?? []), container.id]);
  }

  const images = new Map<string, ContainerManagerImageDto>();

  for (const row of parseNdjson(sections.images)) {
    const id = str(row['ID']);

    if (!id) continue;

    const repository = str(row['Repository']);
    const tag = str(row['Tag']);
    const reference = repository && repository !== '<none>' ? `${repository}:${tag ?? 'latest'}` : null;
    const existing = images.get(id);

    if (existing) {
      if (reference && tag !== '<none>') existing.tags.push(reference);

      continue;
    }

    images.set(id, {
      id,
      tags: reference && tag !== '<none>' ? [reference] : [],
      sizeBytes: parseByteSize(row['Size']),
      createdAt: str(row['CreatedAt']),
      containerIds: containersByImage.get(id) ?? [],
    });
  }

  const containersByVolume = new Map<string, string[]>();

  for (const container of containers) {
    for (const mount of container.mounts ?? []) {
      if (mount.type === 'volume' && mount.name) {
        containersByVolume.set(mount.name, [...(containersByVolume.get(mount.name) ?? []), container.id]);
      }
    }
  }

  const volumes: ContainerManagerVolumeDto[] = parseJsonArray(sections.volumes).flatMap((inspected) => {
    const name = str(inspected['Name']);

    if (!name) return [];

    const labels = labelsOf(inspected['Labels']);

    return [
      {
        name,
        driver: str(inspected['Driver']) ?? 'local',
        mountpoint: str(inspected['Mountpoint']),
        createdAt: str(inspected['CreatedAt']),
        composeProject: labels[COMPOSE_PROJECT_LABEL] ?? null,
        containerIds: containersByVolume.get(name) ?? [],
        owner: ownerFromLabels(labels, resolveOwnerLabel),
      },
    ];
  });
  const containerIdSet = new Set(containers.map((container) => container.id));
  const networks: ContainerManagerNetworkDto[] = parseJsonArray(sections.networks).flatMap((inspected) => {
    const id = str(inspected['Id']);
    const name = str(inspected['Name']);

    if (!id || !name) return [];

    const labels = labelsOf(inspected['Labels']);
    const ipamConfig = Array.isArray(record(inspected['IPAM'])['Config'])
      ? (record(inspected['IPAM'])['Config'] as unknown[]).map(record)
      : [];

    return [
      {
        id,
        name,
        driver: str(inspected['Driver']) ?? '',
        scope: str(inspected['Scope']) ?? '',
        internal: inspected['Internal'] === true,
        builtin: BUILTIN_NETWORKS.has(name),
        attachable: inspected['Scope'] !== 'swarm' || inspected['Attachable'] === true,
        stack: labels[STACK_LABEL] ?? null,
        subnets: ipamConfig.map((config) => str(config['Subnet'])).filter((value): value is string => !!value),
        gateways: ipamConfig.map((config) => str(config['Gateway'])).filter((value): value is string => !!value),
        composeProject: labels[COMPOSE_PROJECT_LABEL] ?? null,
        containerIds: Object.keys(record(inspected['Containers'])).filter((containerId) =>
          containerIdSet.has(containerId),
        ),
        owner: ownerFromLabels(labels, resolveOwnerLabel),
      },
    ];
  });

  return {
    host: host.memoryBytes > 0 ? hostTotals(host, containers) : null,
    swarm: swarmMembership(info, sections.marker),
    composeProjects: buildComposeProjects(containers, volumes, networks, parseJsonArray(sections.inspect)),
    containers: containers.sort((a, b) => a.name.localeCompare(b.name)),
    images: [...images.values()].sort((a, b) => (a.tags[0] ?? a.id).localeCompare(b.tags[0] ?? b.id)),
    volumes: volumes.sort((a, b) => a.name.localeCompare(b.name)),
    networks: networks.sort((a, b) => a.name.localeCompare(b.name)),
    collectedAt,
  };
}
