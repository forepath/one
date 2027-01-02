import type {
  AgentContainerPart,
  AgentDescription,
  AgentLifecycleHook,
  AgentPolicyChange,
  AgentPolicyPart,
  AgentSidecar,
  NewAgent,
  StoredAgent,
} from '@agenstra/agents-api';
import {
  egressPolicyRequiresGuard,
  normalizeEffectiveEgressPolicy,
} from '@forepath/agenstra/shared/util-opencode-config';
import { BadRequestException, Injectable } from '@nestjs/common';

import { egressGuardContainerName } from '../../constants/egress-guard.constants';
import { AgentEgressService, EGRESS_GUARDED_AGENT_CAP_DROP } from '../../services/agent-egress.service';

/**
 * The egress guard of an environment. It has the network of the container, so it has to run before the container does.
 * Moves with the area `egress`.
 */
@Injectable()
export class EgressOfAgentsService implements AgentLifecycleHook {
  readonly key = 'egress';

  constructor(private readonly egress: AgentEgressService) {}

  /** No environment runs without the guard that its policy asks for: every error ends the creation. */
  async prepareContainer({ id, request }: NewAgent): Promise<AgentContainerPart> {
    if (!request.egressPolicy) return {};

    const egressPolicy = normalizeEffectiveEgressPolicy(request.egressPolicy);

    if (!egressPolicyRequiresGuard(egressPolicy)) {
      return { getRecord: () => ({ egressPolicy, egressStatus: 'inactive' }) };
    }

    if (!this.egress.isEnabled()) {
      throw new BadRequestException(
        'The agent configuration requires egress filtering, but egress guard sidecars are disabled on this agent manager',
      );
    }

    const { guardId, revision } = await this.egress.provisionGuardForNewAgent(id, egressPolicy, null);
    const proxyVariables = Object.entries(this.egress.buildProxyEnv(egressPolicy, true, {}) ?? {});

    return {
      environment: Object.fromEntries(
        proxyVariables.filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
      ),
      sharedNetworkContainerId: guardId,
      capDrop: EGRESS_GUARDED_AGENT_CAP_DROP,
      getRecord: () => ({
        egressPolicy,
        egressStatus: 'active',
        egressGuardContainerId: guardId,
        egressPolicyRevision: revision,
        egressAppliedAt: new Date(),
      }),
      undo: () => this.egress.removeGuardContainer(guardId),
    };
  }

  async beforeStart(agent: StoredAgent): Promise<void> {
    await this.egress.beforeAgentStart(agent);
  }

  async beforeRestart(agent: StoredAgent): Promise<void> {
    await this.egress.beforeAgentRestart(agent);
  }

  async afterStop(agent: StoredAgent): Promise<void> {
    await this.egress.afterAgentStop(agent);
  }

  async containerRemoved(agent: StoredAgent): Promise<void> {
    await this.egress.afterAgentRemove(agent);
  }

  listSidecars({ id, egressGuardContainerId }: StoredAgent): AgentSidecar[] {
    return egressGuardContainerId ? [{ containerId: egressGuardContainerId, name: egressGuardContainerName(id) }] : [];
  }

  async describe(agent: StoredAgent): Promise<AgentDescription> {
    return { egress: await this.egress.describe(agent) };
  }

  /** An existing guard gets new secrets, too, because the proxy of the company is behind it. */
  async applyPolicy({ agent, egress, secrets }: AgentPolicyChange): Promise<AgentPolicyPart> {
    if (egress === undefined && !agent.egressGuardContainerId) return {};

    const { ok, error, proxyEnv, joinGuardId } = await this.egress.applyPolicyForAgent(
      agent.id,
      egress === undefined ? undefined : normalizeEffectiveEgressPolicy(egress),
      secrets,
    );

    return {
      environment: proxyEnv,
      ...(joinGuardId ? { sharedNetworkContainerId: joinGuardId, capDrop: EGRESS_GUARDED_AGENT_CAP_DROP } : {}),
      ...(ok ? {} : { problem: `Egress policy not applied: ${error ?? 'unknown error'}` }),
    };
  }
}
