import type { EnvironmentProgressRun } from '@agenstra/agents-api';
import {
  AGENT_ID_LABEL,
  AGENT_WORKER_LABEL,
  agentWorkerContainerName,
  isMicrovmIsolationLevel,
} from '@agenstra/containers-api';
import {
  CONTAINER_IMAGES,
  CONTAINER_NETWORKS,
  type ContainerCreation,
  type ContainerImagesApi,
  type ContainerNetworksApi,
  CONTAINERS,
  type ContainersApi,
} from '@forepath/agenstra/backend/util-contributor-host';
import { HttpException, Inject, Injectable } from '@nestjs/common';

import { AGENTS_HOST_FOLDER, WORKSPACE_CONTEXT_FOLDER } from '../constants/agent-creation.constants';
import { AGENTS_SETTINGS } from '../constants/agents.settings';
import type { CreatedContainer, PlannedAgent, PreparedContainer } from '../types/agent-creation.types';
import type { AgentsSettings } from '../types/agents-settings.types';

import { AgentIsolationService } from './agent-isolation.service';
import { AgentLifecycleService } from './agent-lifecycle.service';

/** Creates the container in which the assistant of a new environment works. */
@Injectable()
export class WorkerContainersService {
  constructor(
    @Inject(CONTAINERS) private readonly containers: ContainersApi,
    @Inject(CONTAINER_IMAGES) private readonly images: ContainerImagesApi,
    @Inject(CONTAINER_NETWORKS) private readonly networks: ContainerNetworksApi,
    @Inject(AGENTS_SETTINGS.token) private readonly settings: AgentsSettings,
    private readonly isolation: AgentIsolationService,
    private readonly lifecycle: AgentLifecycleService,
  ) {}

  async create(planned: PlannedAgent, progress: EnvironmentProgressRun): Promise<CreatedContainer> {
    const { level } = planned.isolation;
    const image = isMicrovmIsolationLevel(level) ? this.settings.microvmImage : planned.provider.getDockerImage();

    progress.advance('pullingImage');
    await this.images.ensureImageExists(image, (fraction) => progress.reportStepProgress(fraction));
    progress.advance('creatingContainer');

    const { network } = this.settings;

    if (network) await this.networks.ensureNetworkExists(network);

    // For example the egress guard. Without it the container must not exist, so this is not part of the clean-up below.
    const prepared = await this.lifecycle.prepareContainer(planned.agent);

    try {
      const containerId = await this.containers.createContainer(this.describe(planned, prepared, image));

      return { containerId, prepared };
    } catch (error) {
      await prepared.undo();
      this.isolation.recordFailure(level);

      // Never again on a weaker level: people decide that themselves.
      throw error instanceof HttpException
        ? error
        : (this.isolation.describeFailure(level, (error as Error | undefined)?.message || 'unknown error') ?? error);
    }
  }

  private describe(planned: PlannedAgent, prepared: PreparedContainer, image: string): ContainerCreation {
    const { agent, provider, isolation } = planned;

    return {
      name: agentWorkerContainerName(agent.id),
      labels: { [AGENT_ID_LABEL]: agent.id, [AGENT_WORKER_LABEL]: '1' },
      image,
      env: {
        AGENT_NAME: agent.request.name,
        ...provider.server?.getServerEnvironmentVariables(planned.assistantServerPassword),
        ...planned.parts.getEnvironment(),
        ...provider.getEnvironmentVariables?.(),
        ...prepared.environment,
      },
      volumes: [
        { hostPath: planned.volumePath, containerPath: planned.workspacePath, readOnly: false },
        { hostPath: AGENTS_HOST_FOLDER, containerPath: WORKSPACE_CONTEXT_FOLDER, readOnly: true },
      ],
      ...(isolation.runtime ? { runtime: isolation.runtime } : {}),
      ...(isMicrovmIsolationLevel(isolation.level) ? { microvm: true } : {}),
      ...this.describeNetwork(planned, prepared),
    };
  }

  private describeNetwork(
    { provider, parts }: PlannedAgent,
    { sharedNetworkContainerId, capDrop }: PreparedContainer,
  ): Pick<ContainerCreation, 'sharedNetworkContainerId' | 'capDrop' | 'network' | 'ports'> {
    // The other container has the network and the published ports.
    if (sharedNetworkContainerId) return { sharedNetworkContainerId, capDrop: [...capDrop] };

    // The agent manager reaches the container by its address, so the host publishes nothing.
    if (this.settings.network) return { network: this.settings.network };

    return {
      ports: [...(provider.server ? [provider.server.port] : []), ...parts.ports].map((containerPort) => ({
        containerPort,
        hostIp: '127.0.0.1',
      })),
    };
  }
}
