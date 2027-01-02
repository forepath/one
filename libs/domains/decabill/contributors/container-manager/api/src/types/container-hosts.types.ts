import type { ContainerResourceOwner } from './container-projects.types';

/** The server of a service, as `getTarget` returns it. */
export interface ContainerHostTarget {
  readonly subscriptionId: string;
  readonly itemId: string;
  /** Customer who owns the service. */
  readonly ownerUserId: string;
}

export interface ContainerExecOptions {
  timeoutMs?: number;
  input?: string;
}

export interface ContainerExecResult {
  /** `null` when the command did not end by itself. */
  code: number | null;
  stdout: string;
  stderr: string;
}

export interface ContainerNetwork {
  name: string;
  driver: string;
  scope: string;
  internal: boolean;
  /** Network of Docker or of the swarm itself, such as `bridge` or `ingress`. */
  builtin: boolean;
  /** Single containers can join. */
  attachable: boolean;
  composeProject: string | null;
  owner: ContainerResourceOwner | null;
}

/** What the server has, and what the limits of its running containers add up to. */
export interface ContainerHostResources {
  cpus: number;
  memoryBytes: number;
  limitedMemoryBytes: number;
}

export interface ContainerHostOverview {
  networks: ContainerNetwork[];
  /** `null` when Docker does not say it. */
  host: ContainerHostResources | null;
}

/** What is on a server, by name. */
export interface ContainerInventory {
  /** `owner` is the key of the add-on that manages the project. */
  projects: Array<{ name: string; owner: string | null; running: boolean }>;
  volumes: Array<{ name: string; inUse: boolean }>;
  /** Services of a swarm with containers on this server. */
  swarmServices: Array<{ name: string; stack: string | null; running: boolean }>;
}
