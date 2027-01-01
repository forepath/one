import {
  CONTAINER_OWNER_LABEL,
  CONTAINER_OWNER_MODULE_PATTERN,
  CONTAINER_OWNER_REF_LABEL,
} from '../constants/container-manager.constants';
import { SWARM_DEFAULT_NETWORK, SWARM_MARKER_FILE } from '../constants/container-swarm.constants';
import type {
  ContainerManagerComposeProjectDto,
  ContainerManagerContainerDto,
  ContainerManagerHostDto,
  ContainerManagerImageDto,
  ContainerManagerMountDto,
  ContainerManagerNetworkDto,
  ContainerManagerOwnerDto,
  ContainerManagerPortDto,
  ContainerManagerResourcesResponseDto,
  ContainerManagerResourceStatsDto,
  ContainerManagerSwarmTaskDto,
  ContainerManagerVolumeDto,
} from '../dto/container-manager.dto';

import { parseProjectOwners, type ComposeOwner } from './container-manager-compose.utils';
import { limitsFromHostConfig } from './container-manager-limits.utils';

/** Compose labels set by `docker compose` on containers, networks and volumes. */
const COMPOSE_PROJECT_LABEL = 'com.docker.compose.project';
const COMPOSE_SERVICE_LABEL = 'com.docker.compose.service';
const COMPOSE_WORKING_DIR_LABEL = 'com.docker.compose.project.working_dir';
const COMPOSE_CONFIG_FILES_LABEL = 'com.docker.compose.project.config_files';
/** Labels Docker sets on the containers and networks of a swarm. */
const STACK_LABEL = 'com.docker.stack.namespace';
const SWARM_SERVICE_LABEL = 'com.docker.swarm.service.name';
const SWARM_TASK_LABEL = 'com.docker.swarm.task.name';
/** Networks Docker or the swarm create themselves; they cannot be removed. */
const BUILTIN_NETWORKS = new Set(['bridge', 'host', 'none', 'ingress', 'docker_gwbridge', SWARM_DEFAULT_NETWORK]);

/** Exit code of the listing when the Docker daemon does not answer (binary present). */
export const DOCKER_NOT_RUNNING_EXIT_CODE = 125;

/** Sections of the one SSH command that lists every resource (see `CONTAINER_MANAGER_RESOURCES_COMMAND`). */
export const RESOURCE_SECTIONS = ['info', 'marker', 'ps', 'inspect', 'stats', 'images', 'volumes', 'networks'] as const;
export type ResourceSection = (typeof RESOURCE_SECTIONS)[number];

/**
 * Read-only listing of all Docker resources in one SSH round trip. Every id list comes from Docker itself (no user
 * input); empty lists print `[]` instead of calling `inspect` without arguments.
 */
export const CONTAINER_MANAGER_RESOURCES_COMMAND = [
  // Without these checks a missing binary or a stopped daemon would look like an empty host (the id lists stay empty).
  `command -v docker >/dev/null 2>&1 || exit 127`,
  `docker info >/dev/null 2>&1 || { echo 'docker: daemon not reachable' >&2; exit ${DOCKER_NOT_RUNNING_EXIT_CODE}; }`,
  `echo '@@info'; docker info --format '{{json .}}'`,
  `echo '@@marker'; cat ${SWARM_MARKER_FILE} 2>/dev/null; echo`,
  `echo '@@ps'; docker ps -a --no-trunc --format '{{json .}}'`,
  `echo '@@inspect'; ids=$(docker ps -aq --no-trunc); if [ -n "$ids" ]; then docker inspect $ids; else echo '[]'; fi`,
  `echo '@@stats'; docker stats --no-stream --no-trunc --format '{{json .}}'`,
  `echo '@@images'; docker image ls --no-trunc --format '{{json .}}'`,
  `echo '@@volumes'; v=$(docker volume ls -q); if [ -n "$v" ]; then docker volume inspect $v; else echo '[]'; fi`,
  `echo '@@networks'; n=$(docker network ls -q --no-trunc); if [ -n "$n" ]; then docker network inspect $n; else echo '[]'; fi`,
].join('; ');

/** Splits the command output into its sections (unknown markers are ignored). */
export function splitResourceSections(raw: string): Partial<Record<ResourceSection, string>> {
  const sections: Partial<Record<ResourceSection, string>> = {};
  let current: ResourceSection | null = null;
  let buffer: string[] = [];
  const flush = () => {
    if (current) sections[current] = buffer.join('\n');
  };

  for (const line of raw.replace(/\r\n/g, '\n').split('\n')) {
    const marker = /^@@([a-z]+)$/.exec(line.trim());

    if (marker && (RESOURCE_SECTIONS as readonly string[]).includes(marker[1])) {
      flush();
      current = marker[1] as ResourceSection;
      buffer = [];
      continue;
    }

    buffer.push(line);
  }

  flush();

  return sections;
}

export function parseNdjson(raw: string | undefined): Array<Record<string, unknown>> {
  return (raw ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => {
      try {
        const parsed = JSON.parse(line) as unknown;

        return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? [parsed as Record<string, unknown>]
          : [];
      } catch {
        return [];
      }
    });
}

export function parseJsonArray(raw: string | undefined): Array<Record<string, unknown>> {
  try {
    const parsed = JSON.parse((raw ?? '').trim() || '[]') as unknown;

    return Array.isArray(parsed)
      ? parsed.filter((entry): entry is Record<string, unknown> => !!entry && typeof entry === 'object')
      : [];
  } catch {
    return [];
  }
}

/** `188MB`, `1.2GiB`, `512kB` → bytes (Docker prints decimal units). */
export function parseByteSize(raw: unknown): number | null {
  if (typeof raw !== 'string') return null;

  const match = raw.trim().match(/^([\d.]+)\s*([KMGTP]?i?B)?$/i);

  if (!match) return null;

  const value = Number.parseFloat(match[1]);
  const factors: Record<string, number> = {
    B: 1,
    KB: 1000,
    MB: 1000 ** 2,
    GB: 1000 ** 3,
    TB: 1000 ** 4,
    PB: 1000 ** 5,
    KIB: 1024,
    MIB: 1024 ** 2,
    GIB: 1024 ** 3,
    TIB: 1024 ** 4,
  };

  return Number.isFinite(value) ? value * (factors[(match[2] ?? 'B').toUpperCase()] ?? 1) : null;
}

function parsePercent(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;

  if (typeof value !== 'string') return null;

  const n = Number.parseFloat(value.replace('%', '').trim());

  return Number.isFinite(n) ? n : null;
}

function count(value: unknown): number | null {
  const parsed = Number.parseInt(String(value ?? ''), 10);

  return Number.isFinite(parsed) ? parsed : null;
}

function splitPair(raw: unknown): [number | null, number | null] {
  const parts = String(raw ?? '')
    .split('/')
    .map((part) => part.trim());

  return [parts[0] ? parseByteSize(parts[0]) : null, parts[1] ? parseByteSize(parts[1]) : null];
}

/** One `docker stats --format json` row → resource stats. */
export function mapStatsRow(row: Record<string, unknown>): ContainerManagerResourceStatsDto {
  const [memoryUsageBytes, memoryLimitBytes] = splitPair(row['MemUsage']);
  const [blockReadBytes, blockWriteBytes] = splitPair(row['BlockIO']);
  const [networkRxBytes, networkTxBytes] = splitPair(row['NetIO']);

  return {
    cpuPercent: parsePercent(row['CPUPerc'] ?? row['cpu_percent']),
    memoryUsageBytes,
    memoryLimitBytes,
    memoryPercent: parsePercent(row['MemPerc'] ?? row['memory_percent']),
    blockReadBytes,
    blockWriteBytes,
    networkRxBytes,
    networkTxBytes,
    pids: count(row['PIDs']),
  };
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function labelsOf(value: unknown): Record<string, string> {
  const result: Record<string, string> = {};

  for (const [key, label] of Object.entries(record(value))) {
    if (typeof label === 'string') result[key] = label;
  }

  return result;
}

/** Display label of an owner module (defaults to the module key). */
export type ContainerOwnerLabelResolver = (module: string) => string;

/** Owner from the ownership label of a container, volume or network (null when absent or malformed). */
export function ownerFromLabels(
  labels: Record<string, string>,
  resolveLabel: ContainerOwnerLabelResolver = (module) => module,
): ContainerManagerOwnerDto | null {
  const module = labels[CONTAINER_OWNER_LABEL]?.trim() ?? '';

  return CONTAINER_OWNER_MODULE_PATTERN.test(module) ? { module, label: resolveLabel(module) } : null;
}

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
    for (const mount of container.mounts) {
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
  const sum = (key: 'cpus' | 'memoryBytes') =>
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

/** Owners of the containers of every compose project; projects with a container that belongs to nobody are left out. */
export function projectOwnersOf(raw: string): Map<string, ComposeOwner[]> {
  const lines = new Map<string, string[]>();

  for (const entry of parseJsonArray(splitResourceSections(raw).inspect)) {
    const labels = labelsOf(record(entry['Config'])['Labels']);
    const project = labels[COMPOSE_PROJECT_LABEL];

    if (!project) continue;

    const line = `${labels[CONTAINER_OWNER_LABEL] ?? ''}/${labels[CONTAINER_OWNER_REF_LABEL] ?? ''}`;

    lines.set(project, [...(lines.get(project) ?? []), line]);
  }

  return new Map(
    [...lines].flatMap(([project, found]) => {
      const owners = parseProjectOwners(found);

      return owners ? [[project, owners] as const] : [];
    }),
  );
}

/** Compose projects aggregated from the compose labels of containers, volumes and networks. */
function buildComposeProjects(
  containers: ContainerManagerContainerDto[],
  volumes: ContainerManagerVolumeDto[],
  networks: ContainerManagerNetworkDto[],
  inspected: Array<Record<string, unknown>>,
): ContainerManagerComposeProjectDto[] {
  const labelsById = new Map(
    inspected.map((entry) => [str(entry['Id']) ?? '', labelsOf(record(entry['Config'])['Labels'])] as const),
  );
  const projects = new Map<string, ContainerManagerComposeProjectDto>();
  const project = (name: string): ContainerManagerComposeProjectDto => {
    let entry = projects.get(name);

    if (!entry) {
      entry = {
        name,
        workingDir: null,
        configFiles: [],
        services: [],
        containerIds: [],
        runningCount: 0,
        volumeNames: [],
        networkIds: [],
        owner: null,
      };
      projects.set(name, entry);
    }

    return entry;
  };

  for (const container of containers) {
    if (!container.composeProject) continue;

    const entry = project(container.composeProject);
    const labels = labelsById.get(container.id) ?? {};

    entry.containerIds.push(container.id);
    entry.runningCount += container.state === 'running' ? 1 : 0;
    entry.workingDir ??= labels[COMPOSE_WORKING_DIR_LABEL] ?? null;
    entry.owner ??= container.owner ?? null;

    if (container.composeService && !entry.services.includes(container.composeService)) {
      entry.services.push(container.composeService);
    }

    for (const file of (labels[COMPOSE_CONFIG_FILES_LABEL] ?? '').split(',')) {
      if (file.trim() && !entry.configFiles.includes(file.trim())) entry.configFiles.push(file.trim());
    }
  }

  for (const volume of volumes) {
    if (!volume.composeProject) continue;

    const entry = project(volume.composeProject);

    entry.volumeNames.push(volume.name);
    entry.owner ??= volume.owner;
  }

  for (const network of networks) {
    if (!network.composeProject) continue;

    const entry = project(network.composeProject);

    entry.networkIds.push(network.id);
    entry.owner ??= network.owner;
  }

  return [...projects.values()]
    .map((entry) => ({ ...entry, services: entry.services.sort() }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
