import type { ContainerLimits } from './container-swarms.types';

export interface ContainerManagerResourceStats {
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
export interface ContainerManagerSwarmTask {
  stack: string | null;
  service: string;
  task: string;
}

export interface ContainerManagerPort {
  privatePort: number;
  publicPort: number | null;
  type: string;
  ip: string | null;
}

export interface ContainerManagerMount {
  type: string;
  name: string | null;
  source: string | null;
  destination: string;
  readOnly: boolean;
}

export interface ContainerManagerContainer {
  id: string;
  name: string;
  image: string;
  state: string;
  status: string;
  createdAt: string | null;
  stats: ContainerManagerResourceStats | null;
  imageId?: string | null;
  startedAt?: string | null;
  restartCount?: number;
  health?: string | null;
  composeProject?: string | null;
  composeService?: string | null;
  networks?: string[];
  ports?: ContainerManagerPort[];
  mounts?: ContainerManagerMount[];
  limits?: ContainerLimits;
  swarm?: ContainerManagerSwarmTask | null;
  owner?: ContainerManagerOwner | null;
}

export interface ContainerManagerContainersResponse {
  containers: ContainerManagerContainer[];
  collectedAt: string;
}

export interface ContainerManagerStatsHistoryPoint {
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

export interface ContainerManagerStatsHistoryResponse {
  containerId: string;
  points: ContainerManagerStatsHistoryPoint[];
}

export interface ContainerManagerLogsResponse {
  containerId: string;
  lines: string[];
  collectedAt: string;
  truncated: boolean;
  tail: number;
}

export interface ContainerManagerImage {
  id: string;
  tags: string[];
  sizeBytes: number | null;
  createdAt: string | null;
  containerIds: string[];
}

export interface ContainerManagerVolume {
  name: string;
  driver: string;
  mountpoint: string | null;
  createdAt: string | null;
  composeProject: string | null;
  containerIds: string[];
  owner?: ContainerManagerOwner | null;
}

export interface ContainerManagerNetwork {
  id: string;
  name: string;
  driver: string;
  scope: string;
  internal: boolean;
  builtin: boolean;
  /** Single containers can join. */
  attachable?: boolean;
  /** Stack of a swarm the network belongs to. */
  stack?: string | null;
  subnets: string[];
  gateways: string[];
  composeProject: string | null;
  containerIds: string[];
  owner?: ContainerManagerOwner | null;
}

/** Add-on that manages a resource (read-only here; changed in that add-on). */
export interface ContainerManagerOwner {
  module: string;
  label: string;
  /** Compose projects only: the add-on does not know the project here any more. It can only be removed. */
  leftOver?: true;
}

export interface ContainerManagerComposeProject {
  name: string;
  workingDir: string | null;
  configFiles: string[];
  services: string[];
  containerIds: string[];
  runningCount: number;
  volumeNames: string[];
  networkIds: string[];
  owner?: ContainerManagerOwner | null;
}

/** What the server has and what the limits of its running containers add up to. */
export interface ContainerManagerHost {
  cpus: number;
  memoryBytes: number;
  limitedCpus: number;
  limitedMemoryBytes: number;
  unlimitedCount: number;
  memoryOvercommitted: boolean;
}

export interface ContainerManagerResourcesResponse {
  composeProjects: ContainerManagerComposeProject[];
  containers: ContainerManagerContainer[];
  images: ContainerManagerImage[];
  volumes: ContainerManagerVolume[];
  networks: ContainerManagerNetwork[];
  host?: ContainerManagerHost | null;
  /** `foreign`: set up on the server outside of the console. */
  swarm?: 'none' | 'decabill' | 'foreign';
  collectedAt: string;
}

export type ContainerManagerContainerAction = 'start' | 'stop' | 'restart';
export type ContainerManagerRemovableType = 'image' | 'volume' | 'network';
export type ContainerManagerResourceType = 'compose' | 'container' | ContainerManagerRemovableType;

/** A selectable entry of the resource list (`id`: container / image / network id, volume or compose project name). */
export interface ContainerManagerResourceRef {
  type: ContainerManagerResourceType;
  id: string;
}

export interface ContainerManagerActionResponse {
  action: ContainerManagerContainerAction | 'remove' | 'create' | 'update' | 'redeploy' | 'limits';
  resourceType: 'container' | 'compose' | ContainerManagerRemovableType;
  resourceId: string;
  performedAt: string;
}

/** Compose file and `.env` of a project as they are on the host. */
export interface ContainerManagerComposeFiles {
  name: string;
  directory: string;
  configFiles: string[];
  editable: boolean;
  managed: boolean;
  composeYaml: string;
  env: string;
  lastDeployedAt: string | null;
  owner?: ContainerManagerOwner | null;
  /** Template a detached project was prefilled from (informational). */
  origin?: string | null;
}

/** Options of create, update and redeploy. */
export interface ContainerManagerComposeDeployOptions {
  /** Pull newer images first. */
  pull?: boolean;
  /** Recreate anonymous volumes instead of reusing their data. */
  renewVolumes?: boolean;
}

export interface ContainerManagerComposeSave extends ContainerManagerComposeDeployOptions {
  composeYaml: string;
  env: string;
  /** Create only: template the project was prefilled from (`application-store:<app>@<version>`). */
  origin?: string;
}

/** What is open in the editor: a new project (`name: null`) or the files of an existing one. */
export interface ContainerManagerComposeEditor {
  name: string | null;
  files: ContainerManagerComposeFiles | null;
  loading: boolean;
}
