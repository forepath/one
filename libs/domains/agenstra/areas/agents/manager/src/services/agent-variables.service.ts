import {
  CONFIG_SYNC_ENVIRONMENT_PROGRESS_STEPS,
  CONFIG_SYNC_RESTART_ENVIRONMENT_PROGRESS_STEPS,
  parseAgentEnvironmentBaseline,
  serializeAgentEnvironmentBaseline,
  shieldAgentEnvironmentVariables,
  withAgentEnvironmentLock,
} from '@agenstra/agents-api';
import { isolationRuntimeArgs, isolationRuntimeOptions } from '@agenstra/containers-api';
import {
  CONTAINER_ADDRESSES,
  CONTAINER_EXEC,
  type ContainerAddressesApi,
  type ContainerExecApi,
  CONTAINERS,
  type ContainersApi,
} from '@forepath/agenstra/backend/util-contributor-host';
import { isPemCertificateMaterial } from '@forepath/agenstra/shared/util-opencode-config';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { NETWORK_CERTIFICATE_PATH } from '../constants/agent-creation.constants';
import { AGENTS_SETTINGS } from '../constants/agents.settings';
import { AgentsRepository } from '../repositories/agents.repository';
import type { ConfigurationRun, ContainerChange, ContainerVariables } from '../types/agent-environment.types';
import type { AgentsSettings } from '../types/agents-settings.types';
import { hasChanges, planContainerVariables } from '../utils/container-variables.utils';
import { isolationRuntimesOf } from '../utils/isolation-runtimes.utils';
import { escapeForShell } from '../utils/shell.utils';

import { EnvironmentProgressService } from './environment-progress.service';

/** Brings the variables of a configuration into the container of an environment. */
@Injectable()
export class AgentVariablesService {
  private readonly logger = new Logger(AgentVariablesService.name);

  constructor(
    private readonly agents: AgentsRepository,
    @Inject(CONTAINERS) private readonly containers: ContainersApi,
    @Inject(CONTAINER_EXEC) private readonly commands: ContainerExecApi,
    @Inject(CONTAINER_ADDRESSES) private readonly addresses: ContainerAddressesApi,
    @Inject(AGENTS_SETTINGS.token) private readonly settings: AgentsSettings,
    private readonly progress: EnvironmentProgressService,
  ) {}

  /** The container is only restarted or replaced when something is different. */
  async apply(run: ConfigurationRun, containerId: string, change: ContainerVariables): Promise<ContainerChange> {
    const planned = planContainerVariables(change);
    const certificate = planned['NODE_EXTRA_CA_CERTS'];

    if (certificate && isPemCertificateMaterial(certificate)) {
      try {
        planned['NODE_EXTRA_CA_CERTS'] = await this.writeCertificate(containerId, certificate);
      } catch (error) {
        return { ok: false, error: `Failed to write CA cert: ${(error as Error).message ?? 'unknown'}` };
      }
    }

    return await withAgentEnvironmentLock(run.agentId, () =>
      this.applyShielded(run, containerId, planned, change.policy),
    );
  }

  /** Returns where it is in the container. */
  private async writeCertificate(containerId: string, certificate: string): Promise<string> {
    const home = await this.addresses.getContainerHomeDirectory(containerId);
    const path = `${home.replace(/\/$/, '')}/${NETWORK_CERTIFICATE_PATH}`;
    const folder = path.slice(0, path.lastIndexOf('/'));

    await this.commands.sendCommandToContainer(containerId, `mkdir -p ${escapeForShell(folder)}`);
    // As input and not as argument, because lists of processes and logs show those.
    await this.commands.sendCommandToContainer(
      containerId,
      ['sh', '-c', `base64 -d > ${escapeForShell(path)}`],
      Buffer.from(certificate, 'utf-8').toString('base64'),
    );

    return path;
  }

  /** The variables that people have set for this environment win. Only the value behind them changes. */
  private async applyShielded(
    run: ConfigurationRun,
    containerId: string,
    planned: Record<string, string | undefined>,
    { sharedNetworkContainerId, capDrop = [] }: ContainerVariables['policy'],
  ): Promise<ContainerChange> {
    const { agentId } = run;
    const agent = await this.agents.findById(agentId);
    const { env, baseline, baselineChanged } = shieldAgentEnvironmentVariables(
      planned,
      parseAgentEnvironmentBaseline(agent?.environmentVariableBaseline),
    );

    if (baselineChanged && baseline) {
      await this.agents.update(agentId, { environmentVariableBaseline: serializeAgentEnvironmentBaseline(baseline) });
    }

    const current = await this.containers.getContainerEnvironmentMap(containerId);

    if (!sharedNetworkContainerId && !hasChanges(env, current)) return { ok: true, containerId, change: 'none' };

    try {
      const runtimes = isolationRuntimesOf(this.settings);
      // The network of a container cannot change. Otherwise only old containers have to be replaced.
      const strategy = sharedNetworkContainerId
        ? 'recreate'
        : await this.containers.getEnvironmentApplyStrategy(containerId, ...isolationRuntimeArgs(agent, runtimes));
      const isRestart = strategy === 'restart';

      run.progress = this.progress.start({
        agentId,
        agentName: run.agentName,
        operation: 'update',
        steps: isRestart ? CONFIG_SYNC_RESTART_ENVIRONMENT_PROGRESS_STEPS : CONFIG_SYNC_ENVIRONMENT_PROGRESS_STEPS,
      });
      run.progress.advance(isRestart ? 'restartingContainer' : 'recreatingContainer');

      const newContainerId = await this.containers.updateContainer(containerId, {
        env,
        ...isolationRuntimeOptions(agent, runtimes),
        ...(sharedNetworkContainerId ? { sharedNetworkContainerId, capDrop: [...capDrop] } : {}),
      });

      if (newContainerId !== containerId) await this.agents.update(agentId, { containerId: newContainerId });

      this.logger.log(`Applied env secrets for agent ${agentId} (container ${containerId} -> ${newContainerId})`);

      return {
        ok: true,
        containerId: newContainerId,
        change: newContainerId === containerId ? 'restarted' : 'replaced',
      };
    } catch (error) {
      return { ok: false, error: `Failed to apply env secrets: ${(error as Error).message ?? 'unknown'}` };
    }
  }
}
