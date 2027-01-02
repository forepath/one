import type {
  AgentConfigurationChange,
  AgentConfigurationChangesApi,
  AgentEnvironmentChange,
  AgentEnvironmentChangeResult,
} from '@forepath/agenstra/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { AgentsRepository } from '../repositories/agents.repository';
import type { ConfigurationRun } from '../types/agent-environment.types';

import { AgentAssistantsService } from './agent-assistants.service';
import { AgentLifecycleService } from './agent-lifecycle.service';
import { AgentVariablesService } from './agent-variables.service';

/**
 * The part of a configuration that the platform applies itself, whatever assistant works in the environment: security
 * policy, proxy, certificates and variables. The assistant applies the rest.
 */
@Injectable()
export class AgentConfigurationChangesService implements AgentConfigurationChangesApi {
  constructor(
    private readonly agents: AgentsRepository,
    private readonly variables: AgentVariablesService,
    private readonly agentAssistants: AgentAssistantsService,
    private readonly lifecycle: AgentLifecycleService,
  ) {}

  begin(agentId: string): AgentConfigurationChange {
    const run: ConfigurationRun = { agentId, agentName: agentId };

    return {
      applyEnvironment: (change) => this.applyEnvironment(run, change),
      complete: (names) => {
        run.progress?.complete();
        this.lifecycle.configurationApplied(agentId, names);
      },
      fail: (error) => run.progress?.fail(error),
    };
  }

  private async applyEnvironment(
    run: ConfigurationRun,
    { secrets, variables, platformPolicy }: AgentEnvironmentChange,
  ): Promise<AgentEnvironmentChangeResult> {
    const { agentId } = run;
    const agent = await this.agents.findById(agentId);

    if (!agent) return { ok: false, error: `Agent with ID '${agentId}' not found` };

    if (!agent.containerId) return { ok: false, defer: true, error: 'no running container' };

    run.agentName = agent.name;

    // Before the variables, so that a new guard and its variables only need one replacement of the container.
    const policy = await this.lifecycle.applyPolicy({ agent, secrets, ...platformPolicy });
    const applied = await this.variables.apply(run, agent.containerId, { secrets, variables, policy });

    if (applied.ok === false) return { ok: false, error: applied.error };

    const containerId =
      applied.change === 'none'
        ? applied.containerId
        : await this.continueAfterRestart(run, applied.containerId, applied.change === 'replaced');

    return { ok: true, containerId, ...(policy.problem ? { egressProblem: policy.problem } : {}) };
  }

  private async continueAfterRestart(
    { agentId, progress }: ConfigurationRun,
    containerId: string,
    isReplaced: boolean,
  ): Promise<string> {
    this.agentAssistants.invalidateConnections(agentId);
    progress?.advance('waitingForHealthy');
    await this.agentAssistants.waitForHealthy(agentId, containerId);

    // Files with access data were in the old container.
    if (isReplaced) {
      progress?.advance('restoringGitCredentials');
      await this.lifecycle.restoreCredentials(agentId, containerId);
    }

    progress?.advance('finalizing');

    const agent = await this.agents.findById(agentId);

    await this.lifecycle.reattach(agentId);

    return agent?.containerId ?? containerId;
  }
}
