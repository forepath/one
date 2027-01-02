import { HOST_ISOLATION, type HostIsolationApi, type HostIsolationCapabilitiesDto } from '@agenstra/containers-api';
import {
  CONTAINER_ADDRESSES,
  CONTAINER_EXEC,
  CONTAINER_FILES,
  CONTAINER_IMAGES,
  CONTAINER_LOGS,
  CONTAINER_NETWORKS,
  CONTAINER_STATUS,
  type ContainerAddressesApi,
  type ContainerCreation,
  type ContainerExecApi,
  type ContainerFilesApi,
  type ContainerImagesApi,
  type ContainerNetworksApi,
  CONTAINERS,
  type ContainersApi,
  type ContainerStatusApi,
  type ContainerSummary,
  type ContainerUpdate,
  defineAgenstraArea,
  type EgressGuardContainer,
  type EnvironmentApplyStrategy,
} from '@forepath/agenstra/backend/util-contributor-host';
import { type Registration } from '@forepath/shared/backend/util-contributors';
import type { ApiToken } from '@forepath/shared/shared/util-contributor-contract';

import type { RecordedCalls } from './recorded-calls.testing';

interface Container extends ContainerSummary {
  env: Record<string, string>;
}

const GUARD_STATUS = JSON.stringify({ revision: 'old', mode: 'enforce', applied: 'old', squid: true, dnsmasq: true });

/** Containers in memory instead of Docker. Nothing here ever reaches a real one. */
export class RecordedContainers
  implements
    ContainersApi,
    Pick<ContainerExecApi, 'sendCommandToContainer' | 'startStreamingExec'>,
    Pick<ContainerFilesApi, 'putFilesIntoContainer'>,
    Pick<ContainerStatusApi, 'inspectContainerSummary' | 'listContainersByLabel'>,
    Pick<ContainerImagesApi, 'ensureImageExists'>,
    Pick<ContainerNetworksApi, 'ensureNetworkExists'>,
    ContainerAddressesApi
{
  readonly containers = new Map<string, Container>();
  strategy: EnvironmentApplyStrategy = 'restart';
  /** Returns the message of the error that this call ends with. */
  failOn: (name: string, ...values: unknown[]) => string | undefined = () => undefined;
  capabilities: HostIsolationCapabilitiesDto = {
    revision: 'sha256:host',
    probedAt: null,
    probing: false,
    levels: {
      standard: { rank: 1, runtime: 'runc', state: 'ready' },
      sandboxed: { rank: 2, runtime: 'runsc-systrap', state: 'unsupported' },
      'sandboxed-kvm': { rank: 3, runtime: 'runsc-kvm', state: 'unsupported' },
      microvm: { rank: 4, runtime: 'runc', state: 'unsupported' },
    },
    recommendedLevel: 'standard',
    availableLevels: ['standard'],
  };
  private created = 0;

  constructor(private readonly calls: RecordedCalls) {}

  add(container: Partial<Container> = {}): string {
    const id = container.id ?? `container-${++this.created}`;

    this.containers.set(id, {
      running: true,
      startedAt: new Date(),
      networkMode: null,
      labels: {},
      env: {},
      ...container,
      id,
    });

    return id;
  }

  async createContainer(options: ContainerCreation): Promise<string> {
    this.call('createContainer', options);

    const shared = options.sharedNetworkContainerId;

    return this.add({
      networkMode: shared ? `container:${shared}` : (options.network ?? null),
      labels: options.labels ?? {},
      env: Object.fromEntries(
        Object.entries(options.env ?? {}).filter((entry): entry is [string, string] => !!entry[1]),
      ),
    });
  }

  async createEgressGuardContainer(options: EgressGuardContainer): Promise<string> {
    this.call('createEgressGuardContainer', options);

    return this.add({ labels: options.labels });
  }

  async getEnvironmentApplyStrategy(containerId: string, runtime?: string): Promise<EnvironmentApplyStrategy> {
    this.call('getEnvironmentApplyStrategy', containerId, runtime);

    return this.strategy;
  }

  async updateContainer(containerId: string, options: ContainerUpdate): Promise<string> {
    this.call('updateContainer', containerId, options);

    const old = this.containers.get(containerId);
    const env = { ...old?.env, ...options.env };

    for (const [key, value] of Object.entries(env)) if (value === undefined) delete env[key];

    if (this.strategy === 'restart' && !options.sharedNetworkContainerId) {
      if (old) old.env = env as Record<string, string>;

      return containerId;
    }

    this.containers.delete(containerId);

    return this.add({
      ...old,
      id: undefined,
      env: env as Record<string, string>,
      networkMode: options.sharedNetworkContainerId
        ? `container:${options.sharedNetworkContainerId}`
        : (old?.networkMode ?? null),
    });
  }

  async startContainer(containerId: string): Promise<void> {
    this.call('startContainer', containerId);
    this.setRunning(containerId, true);
  }

  async stopContainer(containerId: string): Promise<void> {
    this.call('stopContainer', containerId);
    this.setRunning(containerId, false);
  }

  async restartContainer(containerId: string): Promise<void> {
    this.call('restartContainer', containerId);
    this.setRunning(containerId, true);
  }

  async deleteContainer(containerId: string): Promise<void> {
    this.call('deleteContainer', containerId);
    this.containers.delete(containerId);
  }

  async removeContainersByImageNameSubstring(images: string[]): Promise<number> {
    this.call('removeContainersByImageNameSubstring', images);

    return 0;
  }

  async renameContainerIfNeeded(containerId: string, name: string): Promise<'renamed'> {
    this.call('renameContainerIfNeeded', containerId, name);

    return 'renamed';
  }

  async getContainerEnvironmentMap(containerId: string): Promise<Record<string, string>> {
    this.call('getContainerEnvironmentMap', containerId);

    return { ...this.containers.get(containerId)?.env };
  }

  async sendCommandToContainer(
    ...[containerId, command, , , options]: Parameters<ContainerExecApi['sendCommandToContainer']>
  ): Promise<string> {
    this.call('sendCommandToContainer', containerId, command, options);

    return Array.isArray(command) && command.includes('status') ? GUARD_STATUS : '';
  }

  async startStreamingExec(containerId: string, command: string[]): Promise<{ stop: () => Promise<void> }> {
    this.call('startStreamingExec', containerId, command.at(-1));

    return { stop: async () => this.call('stopStreamingExec', containerId) };
  }

  async putFilesIntoContainer(
    ...[containerId, folder, files]: Parameters<ContainerFilesApi['putFilesIntoContainer']>
  ): Promise<void> {
    this.call(
      'putFilesIntoContainer',
      containerId,
      folder,
      files.map(({ name }) => name),
    );
  }

  async inspectContainerSummary(containerId: string): Promise<ContainerSummary | null> {
    this.call('inspectContainerSummary', containerId);

    return this.containers.get(containerId) ?? null;
  }

  async listContainersByLabel(): Promise<[]> {
    return [];
  }

  async ensureImageExists(image: string, onProgress?: (fraction: number) => void): Promise<void> {
    this.call('ensureImageExists', image);
    onProgress?.(0.5);
  }

  async ensureNetworkExists(name: string): Promise<void> {
    this.call('ensureNetworkExists', name);
  }

  async getContainerHomeDirectory(containerId: string): Promise<string> {
    this.call('getContainerHomeDirectory', containerId);

    return '/home/agenstra';
  }

  async resolveContainerHttpBaseUrl(): Promise<string> {
    return 'http://127.0.0.1:1';
  }

  /** Takes the place of the area `containers`, so that no service of it exists. */
  createArea(): Registration {
    const isolation: HostIsolationApi = {
      getCapabilities: () => this.capabilities,
      getCapabilitiesForCreation: async () => {
        this.call('isolation.getCapabilitiesForCreation');

        return this.capabilities;
      },
      probe: async () => this.capabilities,
      whenMicrovmProbed: async () => this.capabilities,
      recordRuntimeSuccess: (level) => this.call('isolation.recordRuntimeSuccess', level),
      recordRuntimeFailure: (level) => this.call('isolation.recordRuntimeFailure', level),
    };
    const offer = (token: ApiToken<unknown>, value: object) => ({
      token,
      implementation: class {
        constructor() {
          return value;
        }
      },
    });

    return defineAgenstraArea({
      key: 'containers',
      provides: [
        ...[
          CONTAINERS,
          CONTAINER_EXEC,
          CONTAINER_FILES,
          CONTAINER_STATUS,
          CONTAINER_IMAGES,
          CONTAINER_NETWORKS,
          CONTAINER_LOGS,
          CONTAINER_ADDRESSES,
        ].map((token) => offer(token, this)),
        offer(HOST_ISOLATION, isolation),
      ],
    });
  }

  private call(name: string, ...values: unknown[]): void {
    this.calls.record(name, ...values);

    const problem = this.failOn(name, ...values);

    if (problem) throw new Error(problem);
  }

  private setRunning(containerId: string, running: boolean): void {
    const container = this.containers.get(containerId);

    if (container) Object.assign(container, { running, startedAt: new Date() });
  }
}
