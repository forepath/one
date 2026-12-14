/** Container Manager API types (owned by the Container Manager console module). */

export interface ContainerManagerResourceStats {
  cpuPercent: number | null;
  memoryUsageBytes: number | null;
  memoryLimitBytes: number | null;
  memoryPercent: number | null;
  blockReadBytes: number | null;
  blockWriteBytes: number | null;
  networkRxBytes: number | null;
  networkTxBytes: number | null;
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
}

export interface ContainerManagerNetwork {
  id: string;
  name: string;
  driver: string;
  scope: string;
  internal: boolean;
  builtin: boolean;
  subnets: string[];
  gateways: string[];
  composeProject: string | null;
  containerIds: string[];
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
}

export interface ContainerManagerResourcesResponse {
  composeProjects: ContainerManagerComposeProject[];
  containers: ContainerManagerContainer[];
  images: ContainerManagerImage[];
  volumes: ContainerManagerVolume[];
  networks: ContainerManagerNetwork[];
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
  action: ContainerManagerContainerAction | 'remove' | 'create' | 'update' | 'redeploy';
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
}
