/** How a change of the environment variables reaches a container. */
export type EnvironmentApplyStrategy = 'restart' | 'recreate';

export interface ContainerVolume {
  hostPath: string;
  containerPath: string;
  readOnly?: boolean;
}

export interface ContainerPort {
  containerPort: number;
  hostPort?: number;
  hostIp?: string;
  protocol?: 'tcp' | 'udp';
}

export interface ContainerCreation {
  image?: string;
  env?: Record<string, string | undefined>;
  volumes?: ContainerVolume[];
  ports?: ContainerPort[];
  network?: string;
  /** The container joins the network of this one, for example of its egress guard, which then has the ports. */
  sharedNetworkContainerId?: string;
  capDrop?: string[];
  /** Docker runtime of the isolation level. Always set it, so that the default of the host does not matter. */
  runtime?: string;
  /** Docker makes one up when it is missing. */
  name?: string;
  labels?: Record<string, string>;
  /** Runs the image as a virtual machine. Only images of the worker for virtual machines can do that. */
  microvm?: boolean;
}

export interface ContainerUpdate {
  /** `undefined` as a value removes the variable. */
  env?: Record<string, string | undefined>;
  /** Moves the container into the network of this one. The container is always replaced. */
  sharedNetworkContainerId?: string;
  capDrop?: string[];
  /** Docker runtime of the isolation level. Without it, a new container keeps the one of the old container. */
  runtime?: string;
}

export interface EgressGuardContainer {
  name: string;
  image: string;
  labels: Record<string, string>;
  network?: string;
  /** Ports of the worker. The guard publishes them on free ports of the host. */
  publishPorts?: readonly number[];
  memoryBytes?: number;
}

/** Creates, changes and removes containers. */
export interface ContainersApi {
  /** Creates and starts a container and returns its id. */
  createContainer(options: ContainerCreation): Promise<string>;
  /** What `updateContainer` would do. Throws `NotFoundException` when the container is gone. */
  getEnvironmentApplyStrategy(containerId: string, expectedRuntime?: string): Promise<EnvironmentApplyStrategy>;
  /** Returns the id of the container, which is a new one when the container was replaced. */
  updateContainer(containerId: string, options: ContainerUpdate): Promise<string>;
  startContainer(containerId: string): Promise<void>;
  stopContainer(containerId: string): Promise<void>;
  restartContainer(containerId: string): Promise<void>;
  deleteContainer(containerId: string): Promise<void>;
  /** Removes all containers whose image contains one of the texts. Returns how many. */
  removeContainersByImageNameSubstring(imageSubstrings: string[]): Promise<number>;
  renameContainerIfNeeded(containerId: string, name: string): Promise<'renamed' | 'unchanged' | 'conflict' | 'missing'>;
  /** The variables that programs in the container see. */
  getContainerEnvironmentMap(containerId: string): Promise<Record<string, string>>;
  createEgressGuardContainer(options: EgressGuardContainer): Promise<string>;
}

export interface ContainerCommandOptions {
  user?: string;
  env?: string[];
  preserveLeadingWhitespace?: boolean;
  timeoutMs?: number;
  maxOutputBytes?: number;
}

export interface ContainerOutputOptions {
  user: string;
  maxBytes: number;
  timeoutMs: number;
  acceptExitCodes?: number[];
}

/** Runs commands in containers. In virtual machines they run in the machine and not in the container around it. */
export interface ContainerExecApi {
  sendCommandToContainer(
    containerId: string,
    command: string | string[],
    input?: string | string[],
    checkExitCode?: boolean,
    options?: ContainerCommandOptions,
  ): Promise<string>;
  /** Runs a command that does not end by itself and passes on every line. */
  startStreamingExec(
    containerId: string,
    command: string[],
    onLine: (line: string) => void,
  ): Promise<{ stop: () => Promise<void> }>;
  execCommandStream(
    containerId: string,
    command: string,
    input?: string | string[],
  ): AsyncIterable<{ stream: 'stdout' | 'stderr'; chunk: string }>;
  /** The output as bytes, cut at `maxBytes`. */
  collectExecStdout(
    containerId: string,
    command: string[],
    options: ContainerOutputOptions,
  ): Promise<{ stdout: Buffer; truncated: boolean; exitCode: number | null }>;
}

export interface ContainerFile {
  name: string;
  content: string | Buffer;
  mode?: number;
}

export interface ContainerFilesApi {
  readFileFromContainer(containerId: string, filePath: string): Promise<string>;
  readFileBytesFromContainer(
    containerId: string,
    filePath: string,
    options: { user: string; maxBytes: number },
  ): Promise<Buffer>;
  /** Puts files into an existing folder. They belong to root. */
  putFilesIntoContainer(containerId: string, targetDirectory: string, files: readonly ContainerFile[]): Promise<void>;
}

export interface ContainerSummary {
  id: string;
  running: boolean;
  startedAt: Date | null;
  networkMode: string | null;
  labels: Record<string, string>;
}

export interface LabelledContainer {
  id: string;
  labels: Record<string, string>;
  createdAt: Date;
}

/** Usage of processor, memory and network in the format of Docker. */
export type ContainerStats = object;

export interface ContainerStatusApi {
  getContainerStatus(containerId: string): Promise<{ running: boolean }>;
  getContainerStats(containerId: string): Promise<ContainerStats>;
  /** `null` when the container is gone. */
  inspectContainerSummary(containerId: string): Promise<ContainerSummary | null>;
  /** Stopped containers, too. */
  listContainersByLabel(label: string): Promise<LabelledContainer[]>;
  /** Whether the container can read the files of all environments. */
  hasWorkspaceContextMount(containerId: string): Promise<boolean>;
}

export interface ContainerImagesApi {
  /** Loads the image only when it is missing. `onProgress` gets values from 0 to 1. */
  ensureImageExists(image: string, onProgress?: (fraction: number) => void): Promise<void>;
  /** `null` when the image is not on this host. */
  getImageId(image: string): Promise<string | null>;
}

export interface ContainerNetworksApi {
  ensureNetworkExists(name: string, driver?: string): Promise<void>;
  createNetwork(options: { name?: string; driver?: string; containerIds?: string[] }): Promise<string>;
  deleteNetwork(networkId: string): Promise<void>;
}

export interface ContainerLogsApi {
  /** The logs so far, and then every new line. */
  getContainerLogs(containerId: string): AsyncIterable<string>;
  getContainerLogsSince(containerId: string, sinceSeconds: number, maxBytes?: number): Promise<string>;
}

export interface ContainerAddressesApi {
  /** Home folder of the user that the programs in the container run as. */
  getContainerHomeDirectory(containerId: string): Promise<string>;
  /** Address of a port in the container. Throws `NotFoundException` when the container is gone. */
  resolveContainerHttpBaseUrl(containerId: string, containerPort: number): Promise<string>;
}
