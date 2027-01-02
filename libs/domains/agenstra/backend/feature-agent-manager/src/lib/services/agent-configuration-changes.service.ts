import type {
  AgentConfigurationChange,
  AgentConfigurationChangesApi,
  AgentEnvironmentChange,
  AgentEnvironmentChangeResult,
} from '@forepath/agenstra/backend/util-contributor-host';
import {
  extractNetworkSecrets,
  isPemCertificateMaterial,
  normalizeEffectiveEgressPolicy,
} from '@forepath/agenstra/shared/util-opencode-config';
import { Injectable, Logger } from '@nestjs/common';

import { AgentsRepository } from '../repositories/agents.repository';
import {
  parseAgentEnvironmentBaseline,
  serializeAgentEnvironmentBaseline,
  shieldAgentEnvironmentVariables,
  withAgentEnvironmentLock,
} from '../utils/agent-environment-baseline.utils';
import { isolationRuntimeArgs, isolationRuntimeOptions } from '../utils/container-isolation.utils';

import { AgentAssistantsService } from './agent-assistants.service';
import { type AgentEgressApplyResult, AgentEgressService, EGRESS_GUARDED_AGENT_CAP_DROP } from './agent-egress.service';
import { AgentGraphReferencesService } from './agent-graph-references.service';
import { AgentMessageFiltersService } from './agent-message-filters.service';
import { AgentRuntimeRefreshService } from './agent-runtime-refresh.service';
import { DockerService } from './docker.service';
import {
  CONFIG_SYNC_ENVIRONMENT_PROGRESS_STEPS,
  CONFIG_SYNC_RESTART_ENVIRONMENT_PROGRESS_STEPS,
  EnvironmentProgressService,
  type EnvironmentProgressTracker,
} from './environment-progress.service';

const NETWORK_CA_CERT_RELATIVE_PATH = '.agenstra/extra-ca.pem';
/** POSIX env names only: config-declared names become Docker `NAME=value` entries and plain object keys. */
const CONTAINER_ENV_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

function isContainerEnvName(name: string): boolean {
  return CONTAINER_ENV_NAME_PATTERN.test(name) && name !== '__proto__';
}

function escapeForShell(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/** Carries the progress tracker of a container recreation triggered during config sync. */
interface ConfigSyncProgressRef {
  agentName?: string;
  tracker?: EnvironmentProgressTracker;
}

interface EnvironmentApplyResult extends AgentEnvironmentChangeResult {
  recreated?: boolean;
  restarted?: boolean;
}

/**
 * The part of a configuration that the platform applies itself, whatever assistant works in the environment: security
 * policy, proxy, certificates and environment variables. The assistant applies the rest.
 */
@Injectable()
export class AgentConfigurationChangesService implements AgentConfigurationChangesApi {
  private readonly logger = new Logger(AgentConfigurationChangesService.name);
  private configSyncedBroadcaster?: (agentId: string) => void;

  constructor(
    private readonly agentsRepository: AgentsRepository,
    private readonly dockerService: DockerService,
    private readonly assistants: AgentAssistantsService,
    private readonly environmentProgress: EnvironmentProgressService,
    private readonly agentRuntimeRefresh: AgentRuntimeRefreshService,
    private readonly agentEgress: AgentEgressService,
    private readonly messageFilters: AgentMessageFiltersService,
    private readonly graphReferences: AgentGraphReferencesService,
  ) {}

  registerConfigSyncedBroadcaster(broadcaster: (agentId: string) => void): void {
    this.configSyncedBroadcaster = broadcaster;
  }

  begin(agentId: string): AgentConfigurationChange {
    const progressRef: ConfigSyncProgressRef = {};

    return {
      applyEnvironment: (change) => this.applyEnvironment(agentId, change, progressRef),
      complete: (names) => {
        progressRef.tracker?.complete();
        this.configSyncedBroadcaster?.(agentId);
        // Names of instructions / skills / MCP servers / commands: implicit context of the environment's prompts.
        void this.graphReferences.captureImplicitContext(agentId, names);
      },
      fail: (error) => progressRef.tracker?.fail(error),
    };
  }

  private async applyEnvironment(
    agentId: string,
    { secrets, variables, platformPolicy }: AgentEnvironmentChange,
    progressRef: ConfigSyncProgressRef,
  ): Promise<AgentEnvironmentChangeResult> {
    const agent = await this.agentsRepository.findById(agentId);

    if (!agent) {
      return { ok: false, error: `Agent with ID '${agentId}' not found` };
    }

    if (!agent.containerId) {
      return { ok: false, defer: true, error: 'no running container' };
    }

    progressRef.agentName = agent.name;

    // Platform security policy (layered agent configuration → Security). Message filters take effect
    // immediately; the egress guard is created / updated before the container environment is applied
    // so a topology change (joining the guard namespace) happens in the same recreate.
    if (platformPolicy?.messageFilters !== undefined) {
      await this.messageFilters.store(agentId, platformPolicy.messageFilters);
    }

    let egressPlan: AgentEgressApplyResult | undefined;

    if (platformPolicy?.egress !== undefined || agent.egressGuardContainerId) {
      egressPlan = await this.agentEgress.applyPolicyForAgent(
        agentId,
        platformPolicy?.egress !== undefined ? normalizeEffectiveEgressPolicy(platformPolicy.egress) : undefined,
        secrets,
      );
    }

    const envResult = await this.applyEnvSecretsToContainer(
      agentId,
      agent.containerId,
      secrets,
      variables,
      progressRef,
      egressPlan,
    );

    if (!envResult.ok) {
      return { ok: false, error: envResult.error };
    }

    let containerId = envResult.containerId ?? agent.containerId;

    if (envResult.recreated || envResult.restarted) {
      this.agentRuntimeRefresh.invalidateConnections(agentId);
      progressRef.tracker?.advance('waitingForHealthy');
      await this.assistants.waitForHealthy(agentId, containerId);

      // A recreated container lost the Git credential files from its writable layer.
      if (envResult.recreated) {
        progressRef.tracker?.advance('restoringGitCredentials');
        await this.agentRuntimeRefresh.restoreGitCredentials(agentId, containerId);
      }

      progressRef.tracker?.advance('finalizing');
      const refreshed = await this.agentsRepository.findById(agentId);

      containerId = refreshed?.containerId ?? containerId;
      await this.agentRuntimeRefresh.reattachWatchers(agentId);
    }

    return egressPlan && !egressPlan.ok
      ? { ok: true, containerId, egressProblem: `Egress policy not applied: ${egressPlan.error ?? 'unknown error'}` }
      : { ok: true, containerId };
  }

  /**
   * Apply network proxy/CA secrets, provider credential env vars, and MCP secretEnv
   * via Docker Env. Inline PEM CA material is written to a file; env points at that path.
   * The assistant knows which variables its configuration names.
   */
  private async applyEnvSecretsToContainer(
    agentId: string,
    containerId: string,
    secrets: Record<string, string>,
    variables: AgentEnvironmentChange['variables'],
    progressRef: ConfigSyncProgressRef,
    egressPlan?: AgentEgressApplyResult,
  ): Promise<EnvironmentApplyResult> {
    const network = extractNetworkSecrets(secrets);
    const desiredEnv: Record<string, string | undefined> = {
      HTTP_PROXY: undefined,
      HTTPS_PROXY: undefined,
      NO_PROXY: undefined,
      NODE_EXTRA_CA_CERTS: undefined,
    };

    for (const key of variables.managedKeys) {
      if (isContainerEnvName(key)) {
        desiredEnv[key] = undefined;
      }
    }

    for (const [key, value] of [...Object.entries(network), ...Object.entries(variables.values)]) {
      if (isContainerEnvName(key)) {
        desiredEnv[key] = value;
      }
    }

    // While an egress guard enforces, every proxy variable points at the guard's explicit proxy
    // (the configured upstream proxy is chained by the guard instead).
    for (const [key, value] of Object.entries(egressPlan?.proxyEnv ?? {})) {
      desiredEnv[key] = value;
    }

    if (desiredEnv.NODE_EXTRA_CA_CERTS && isPemCertificateMaterial(desiredEnv.NODE_EXTRA_CA_CERTS)) {
      try {
        const home = await this.dockerService.getContainerHomeDirectory(containerId);
        const certPath = `${home.replace(/\/$/, '')}/${NETWORK_CA_CERT_RELATIVE_PATH}`;
        const certDir = certPath.slice(0, certPath.lastIndexOf('/'));
        const pem = desiredEnv.NODE_EXTRA_CA_CERTS;
        const base64Content = Buffer.from(pem, 'utf-8').toString('base64');

        await this.dockerService.sendCommandToContainer(containerId, `mkdir -p ${escapeForShell(certDir)}`);
        // PEM travels on stdin, never in argv (process listings, exec logs).
        await this.dockerService.sendCommandToContainer(
          containerId,
          ['sh', '-c', `base64 -d > ${escapeForShell(certPath)}`],
          base64Content,
        );
        desiredEnv.NODE_EXTRA_CA_CERTS = certPath;
      } catch (error: unknown) {
        const err = error as { message?: string };

        return { ok: false, error: `Failed to write CA cert: ${err.message ?? 'unknown'}` };
      }
    }

    // Agent-level environment variables stay authoritative; their keys only get a new fallback value.
    return await withAgentEnvironmentLock(agentId, () =>
      this.applyShieldedEnvToContainer(agentId, containerId, desiredEnv, progressRef, egressPlan?.joinGuardId),
    );
  }

  private async applyShieldedEnvToContainer(
    agentId: string,
    containerId: string,
    requestedEnv: Record<string, string | undefined>,
    progressRef: ConfigSyncProgressRef,
    joinGuardId?: string,
  ): Promise<EnvironmentApplyResult> {
    const agent = await this.agentsRepository.findById(agentId);
    const shielded = shieldAgentEnvironmentVariables(
      requestedEnv,
      parseAgentEnvironmentBaseline(agent?.environmentVariableBaseline),
    );
    const desiredEnv = shielded.env;

    if (shielded.baselineChanged && shielded.baseline) {
      await this.agentsRepository.update(agentId, {
        environmentVariableBaseline: serializeAgentEnvironmentBaseline(shielded.baseline),
      });
    }

    const currentEnv = await this.dockerService.getContainerEnvironmentMap(containerId);
    let changed = false;

    for (const key of Object.keys(desiredEnv)) {
      const next = desiredEnv[key];
      const current = currentEnv[key];

      if (next === undefined) {
        if (current !== undefined) {
          changed = true;
        }
      } else if (current !== next) {
        changed = true;
      }
    }

    if (joinGuardId) {
      // Joining the egress guard namespace is a network-mode change: always a recreate.
      changed = true;
    }

    if (!changed) {
      return { ok: true, containerId, recreated: false };
    }

    try {
      // Containers with the mounted environment are restarted in place; legacy ones are recreated once.
      const strategy = joinGuardId
        ? 'recreate'
        : await this.dockerService.getEnvironmentApplyStrategy(containerId, ...isolationRuntimeArgs(agent));

      progressRef.tracker = this.environmentProgress.start({
        agentId,
        agentName: progressRef.agentName ?? agentId,
        operation: 'update',
        steps:
          strategy === 'restart'
            ? CONFIG_SYNC_RESTART_ENVIRONMENT_PROGRESS_STEPS
            : CONFIG_SYNC_ENVIRONMENT_PROGRESS_STEPS,
      });
      progressRef.tracker?.advance(strategy === 'restart' ? 'restartingContainer' : 'recreatingContainer');
      const newContainerId = await this.dockerService.updateContainer(containerId, {
        env: desiredEnv,
        ...isolationRuntimeOptions(agent),
        ...(joinGuardId ? { sharedNetworkContainerId: joinGuardId, capDrop: [...EGRESS_GUARDED_AGENT_CAP_DROP] } : {}),
      });

      if (newContainerId !== containerId) {
        await this.agentsRepository.update(agentId, { containerId: newContainerId });
      }

      this.logger.log(`Applied env secrets for agent ${agentId} (container ${containerId} -> ${newContainerId})`);

      return newContainerId === containerId
        ? { ok: true, containerId, restarted: true }
        : { ok: true, containerId: newContainerId, recreated: true };
    } catch (error: unknown) {
      const err = error as { message?: string };

      return { ok: false, error: `Failed to apply env secrets: ${err.message ?? 'unknown'}` };
    }
  }
}
