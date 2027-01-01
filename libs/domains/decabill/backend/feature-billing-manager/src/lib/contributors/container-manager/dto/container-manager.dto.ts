import type { ContainerLimits } from '../utils/container-compose-document.utils';

export interface ContainerManagerResourceStatsDto {
  cpuPercent: number | null;
  memoryUsageBytes: number | null;
  memoryLimitBytes: number | null;
  memoryPercent: number | null;
  blockReadBytes: number | null;
  blockWriteBytes: number | null;
  networkRxBytes: number | null;
  networkTxBytes: number | null;
  /** Processes and threads. */
  pids?: number | null;
}

/** Service of a swarm a container belongs to: changed there, not on this server. */
export interface ContainerManagerSwarmTaskDto {
  stack: string | null;
  service: string;
  task: string;
}

export interface ContainerManagerPortDto {
  privatePort: number;
  /** Published host port; null when the port is only exposed. */
  publicPort: number | null;
  type: string;
  ip: string | null;
}

export interface ContainerManagerMountDto {
  /** `volume`, `bind` or `tmpfs`. */
  type: string;
  /** Volume name (volumes only). */
  name: string | null;
  source: string | null;
  destination: string;
  readOnly: boolean;
}

/** Add-on that manages a resource (read-only in the Container Manager). */
export interface ContainerManagerOwnerDto {
  module: string;
  label: string;
  /** Compose projects only: the add-on does not know it on this server any more, so it can be removed here. */
  leftOver?: true;
}

export interface ContainerManagerContainerDto {
  id: string;
  name: string;
  image: string;
  state: string;
  status: string;
  createdAt: string | null;
  stats: ContainerManagerResourceStatsDto | null;
  /** Resource listing only (`GET resources`). */
  imageId?: string | null;
  startedAt?: string | null;
  restartCount?: number;
  /** Health check status (`healthy`, `unhealthy`, `starting`) when the image defines one. */
  health?: string | null;
  composeProject?: string | null;
  composeService?: string | null;
  /** Names of the attached networks. */
  networks?: string[];
  ports?: ContainerManagerPortDto[];
  mounts?: ContainerManagerMountDto[];
  /** Set when another add-on manages the container (resource listing only). */
  owner?: ContainerManagerOwnerDto | null;
  /** Limits of the container (resource listing only); null: none. */
  limits?: ContainerLimits;
  /** Set for containers a swarm runs here (resource listing only). */
  swarm?: ContainerManagerSwarmTaskDto | null;
}

export interface ContainerManagerContainersResponseDto {
  containers: ContainerManagerContainerDto[];
  collectedAt: string;
}

export interface ContainerManagerStatsHistoryPointDto {
  timestamp: string;
  cpuPercent: number | null;
  memoryPercent: number | null;
  memoryUsageBytes: number | null;
  memoryLimitBytes: number | null;
  blockReadBytes: number | null;
  blockWriteBytes: number | null;
  networkRxBytes: number | null;
  networkTxBytes: number | null;
}

export interface ContainerManagerStatsHistoryResponseDto {
  containerId: string;
  points: ContainerManagerStatsHistoryPointDto[];
}

export interface ContainerManagerLogsResponseDto {
  containerId: string;
  /** Newest-last docker log lines (timestamps included when available). */
  lines: string[];
  collectedAt: string;
  /** True when the response was clipped to the size budget. */
  truncated: boolean;
  /** Effective `docker logs --tail` value used for this collection. */
  tail: number;
}

export interface ContainerManagerImageDto {
  /** `sha256:…` image id. */
  id: string;
  /** `repository:tag` references (empty for dangling images). */
  tags: string[];
  sizeBytes: number | null;
  createdAt: string | null;
  /** Containers created from this image. */
  containerIds: string[];
}

export interface ContainerManagerVolumeDto {
  name: string;
  driver: string;
  mountpoint: string | null;
  createdAt: string | null;
  composeProject: string | null;
  /** Containers mounting this volume. */
  containerIds: string[];
  owner: ContainerManagerOwnerDto | null;
}

export interface ContainerManagerNetworkDto {
  id: string;
  name: string;
  driver: string;
  scope: string;
  internal: boolean;
  /** Networks of Docker or of the swarm itself (`bridge`, `ingress`, ...): cannot be removed. */
  builtin: boolean;
  /** Single containers can join (always, except for overlay networks that do not allow it). */
  attachable: boolean;
  /** Stack of a swarm the network belongs to. */
  stack: string | null;
  subnets: string[];
  gateways: string[];
  composeProject: string | null;
  containerIds: string[];
  owner: ContainerManagerOwnerDto | null;
}

/** Docker Compose project, aggregated from the compose labels of its containers, volumes and networks. */
export interface ContainerManagerComposeProjectDto {
  name: string;
  workingDir: string | null;
  configFiles: string[];
  services: string[];
  containerIds: string[];
  runningCount: number;
  volumeNames: string[];
  networkIds: string[];
  /** Set when another add-on manages the project: listed read-only, changes are refused. */
  owner: ContainerManagerOwnerDto | null;
}

/** What the server has and what the limits of its running containers add up to. */
export interface ContainerManagerHostDto {
  cpus: number;
  memoryBytes: number;
  limitedCpus: number;
  limitedMemoryBytes: number;
  /** Running containers without a memory limit. */
  unlimitedCount: number;
  /** The memory limits add up to more than the server has. */
  memoryOvercommitted: boolean;
}

export interface ContainerManagerResourcesResponseDto {
  host: ContainerManagerHostDto | null;
  /** `foreign`: set up on the server by somebody else; Decabill does not touch it. */
  swarm: 'none' | 'decabill' | 'foreign';
  composeProjects: ContainerManagerComposeProjectDto[];
  containers: ContainerManagerContainerDto[];
  images: ContainerManagerImageDto[];
  volumes: ContainerManagerVolumeDto[];
  networks: ContainerManagerNetworkDto[];
  collectedAt: string;
}

export const CONTAINER_MANAGER_CONTAINER_ACTIONS = ['start', 'stop', 'restart'] as const;
export type ContainerManagerContainerAction = (typeof CONTAINER_MANAGER_CONTAINER_ACTIONS)[number];

/** Result of a container action or a resource removal. */
export interface ContainerManagerActionResponseDto {
  action: 'start' | 'stop' | 'restart' | 'remove' | 'create' | 'update' | 'redeploy' | 'limits';
  resourceType: 'container' | 'image' | 'volume' | 'network' | 'compose';
  resourceId: string;
  performedAt: string;
}

/** Compose file and `.env` of a project as they are on the host. */
export interface ContainerManagerComposeFilesDto {
  name: string;
  directory: string;
  configFiles: string[];
  /** Only projects started from one compose file can be edited here. */
  editable: boolean;
  /** Created by the Container Manager (`/opt/compose/<name>`; its directory goes with the project). */
  managed: boolean;
  composeYaml: string;
  env: string;
  lastDeployedAt: string | null;
  /** Set when another add-on manages the project (read-only here). */
  owner: ContainerManagerOwnerDto | null;
  /** Informational origin of a project created from a template (`<module>:<app>@<version>`), not an owner. */
  origin: string | null;
}
