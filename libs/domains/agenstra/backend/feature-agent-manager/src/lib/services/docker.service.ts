import {
  CONTAINER_ADDRESSES,
  CONTAINER_EXEC,
  CONTAINER_FILES,
  CONTAINER_IMAGES,
  CONTAINER_LOGS,
  CONTAINER_NETWORKS,
  CONTAINER_STATUS,
  type ContainerAddressesApi,
  type ContainerCommandOptions,
  type ContainerCreation,
  type ContainerExecApi,
  type ContainerFile,
  type ContainerFilesApi,
  type ContainerImagesApi,
  type ContainerLogsApi,
  type ContainerNetworksApi,
  type ContainerOutputOptions,
  CONTAINERS,
  type ContainersApi,
  type ContainerStats,
  type ContainerStatusApi,
  type ContainerSummary,
  type ContainerUpdate,
  type EgressGuardContainer,
  type EnvironmentApplyStrategy,
  type LabelledContainer,
} from '@forepath/agenstra/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

export type { EnvironmentApplyStrategy } from '@forepath/agenstra/backend/util-contributor-host';

/**
 * Everything that the area `containers` offers, in one place for the areas that are still part of this library. Areas in
 * libraries of their own inject what they need. It goes away with the last area here.
 */
@Injectable()
export class DockerService
  implements
    ContainersApi,
    ContainerExecApi,
    ContainerFilesApi,
    ContainerStatusApi,
    ContainerImagesApi,
    ContainerNetworksApi,
    ContainerLogsApi,
    ContainerAddressesApi
{
  constructor(
    @Inject(CONTAINERS) private readonly containers: ContainersApi,
    @Inject(CONTAINER_EXEC) private readonly commands: ContainerExecApi,
    @Inject(CONTAINER_FILES) private readonly files: ContainerFilesApi,
    @Inject(CONTAINER_STATUS) private readonly status: ContainerStatusApi,
    @Inject(CONTAINER_IMAGES) private readonly images: ContainerImagesApi,
    @Inject(CONTAINER_NETWORKS) private readonly networks: ContainerNetworksApi,
    @Inject(CONTAINER_LOGS) private readonly logs: ContainerLogsApi,
    @Inject(CONTAINER_ADDRESSES) private readonly addresses: ContainerAddressesApi,
  ) {}

  createContainer(options: ContainerCreation): Promise<string> {
    return this.containers.createContainer(options);
  }

  getEnvironmentApplyStrategy(containerId: string, expectedRuntime?: string): Promise<EnvironmentApplyStrategy> {
    return this.containers.getEnvironmentApplyStrategy(containerId, expectedRuntime);
  }

  updateContainer(containerId: string, options: ContainerUpdate): Promise<string> {
    return this.containers.updateContainer(containerId, options);
  }

  startContainer(containerId: string): Promise<void> {
    return this.containers.startContainer(containerId);
  }

  stopContainer(containerId: string): Promise<void> {
    return this.containers.stopContainer(containerId);
  }

  restartContainer(containerId: string): Promise<void> {
    return this.containers.restartContainer(containerId);
  }

  deleteContainer(containerId: string): Promise<void> {
    return this.containers.deleteContainer(containerId);
  }

  removeContainersByImageNameSubstring(imageSubstrings: string[]): Promise<number> {
    return this.containers.removeContainersByImageNameSubstring(imageSubstrings);
  }

  renameContainerIfNeeded(
    containerId: string,
    name: string,
  ): Promise<'renamed' | 'unchanged' | 'conflict' | 'missing'> {
    return this.containers.renameContainerIfNeeded(containerId, name);
  }

  getContainerEnvironmentMap(containerId: string): Promise<Record<string, string>> {
    return this.containers.getContainerEnvironmentMap(containerId);
  }

  createEgressGuardContainer(options: EgressGuardContainer): Promise<string> {
    return this.containers.createEgressGuardContainer(options);
  }

  sendCommandToContainer(
    containerId: string,
    command: string | string[],
    input?: string | string[],
    checkExitCode?: boolean,
    options?: ContainerCommandOptions,
  ): Promise<string> {
    return this.commands.sendCommandToContainer(containerId, command, input, checkExitCode, options);
  }

  startStreamingExec(
    containerId: string,
    command: string[],
    onLine: (line: string) => void,
  ): Promise<{ stop: () => Promise<void> }> {
    return this.commands.startStreamingExec(containerId, command, onLine);
  }

  execCommandStream(
    containerId: string,
    command: string,
    input?: string | string[],
  ): AsyncIterable<{ stream: 'stdout' | 'stderr'; chunk: string }> {
    return this.commands.execCommandStream(containerId, command, input);
  }

  collectExecStdout(
    containerId: string,
    command: string[],
    options: ContainerOutputOptions,
  ): Promise<{ stdout: Buffer; truncated: boolean; exitCode: number | null }> {
    return this.commands.collectExecStdout(containerId, command, options);
  }

  readFileFromContainer(containerId: string, filePath: string): Promise<string> {
    return this.files.readFileFromContainer(containerId, filePath);
  }

  readFileBytesFromContainer(
    containerId: string,
    filePath: string,
    options: { user: string; maxBytes: number },
  ): Promise<Buffer> {
    return this.files.readFileBytesFromContainer(containerId, filePath, options);
  }

  putFilesIntoContainer(containerId: string, targetDirectory: string, files: readonly ContainerFile[]): Promise<void> {
    return this.files.putFilesIntoContainer(containerId, targetDirectory, files);
  }

  getContainerStatus(containerId: string): Promise<{ running: boolean }> {
    return this.status.getContainerStatus(containerId);
  }

  getContainerStats(containerId: string): Promise<ContainerStats> {
    return this.status.getContainerStats(containerId);
  }

  inspectContainerSummary(containerId: string): Promise<ContainerSummary | null> {
    return this.status.inspectContainerSummary(containerId);
  }

  listContainersByLabel(label: string): Promise<LabelledContainer[]> {
    return this.status.listContainersByLabel(label);
  }

  hasWorkspaceContextMount(containerId: string): Promise<boolean> {
    return this.status.hasWorkspaceContextMount(containerId);
  }

  ensureImageExists(image: string, onProgress?: (fraction: number) => void): Promise<void> {
    return this.images.ensureImageExists(image, onProgress);
  }

  getImageId(image: string): Promise<string | null> {
    return this.images.getImageId(image);
  }

  ensureNetworkExists(name: string, driver?: string): Promise<void> {
    return this.networks.ensureNetworkExists(name, driver);
  }

  createNetwork(options: { name?: string; driver?: string; containerIds?: string[] }): Promise<string> {
    return this.networks.createNetwork(options);
  }

  deleteNetwork(networkId: string): Promise<void> {
    return this.networks.deleteNetwork(networkId);
  }

  getContainerLogs(containerId: string): AsyncIterable<string> {
    return this.logs.getContainerLogs(containerId);
  }

  getContainerLogsSince(containerId: string, sinceSeconds: number, maxBytes?: number): Promise<string> {
    return this.logs.getContainerLogsSince(containerId, sinceSeconds, maxBytes);
  }

  getContainerHomeDirectory(containerId: string): Promise<string> {
    return this.addresses.getContainerHomeDirectory(containerId);
  }

  resolveContainerHttpBaseUrl(containerId: string, containerPort: number): Promise<string> {
    return this.addresses.resolveContainerHttpBaseUrl(containerId, containerPort);
  }
}
