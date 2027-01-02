import {
  AGENT_LIFECYCLE_HOOK_SOURCE,
  AGENT_LIFECYCLE_HOOKS,
  AGENT_LIFECYCLE_ORDER,
  type AgentContainerPart,
  type AgentContextNames,
  type AgentCreationPart,
  type AgentDescriber,
  type AgentDescription,
  type AgentLifecycleHook,
  type AgentLifecycleHookSource,
  type AgentLifecycleStep,
  type AgentPolicyChange,
  type AgentPolicyPart,
  type AgentSidecar,
  type NewAgent,
  type StoredAgent,
} from '@agenstra/agents-api';
import { Registrations } from '@forepath/shared/backend/util-contributors';
import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

import type { CreationParts, PreparedContainer } from '../types/agent-creation.types';

type HookWith<Step extends AgentLifecycleStep> = AgentLifecycleHook & Required<Pick<AgentLifecycleHook, Step>>;

/**
 * Tells the other areas what happens to an environment, one after the other and always in the same order. Errors are not
 * caught in here, because they have to end the action.
 */
@Injectable()
export class AgentLifecycleService {
  private hooks?: readonly AgentLifecycleHook[];

  constructor(
    private readonly moduleRef: ModuleRef,
    private readonly registrations: Registrations,
  ) {}

  /** Throws when an area is missing in a step or takes part in one that it is not listed in. */
  assertComplete(): void {
    this.listAll();
  }

  planCreation(agent: NewAgent): CreationParts {
    const parts = this.hooksOf('planCreation').map((hook) => hook.planCreation(agent));

    return {
      getEnvironment: () => this.merge(parts.map((part) => part.getEnvironment?.())),
      ports: parts.flatMap(({ ports = [] }) => ports),
      record: this.merge<Partial<StoredAgent>>(parts.map(({ record }) => record)),
      prepareWorkspace: async (container) => {
        for (const part of parts) await part.prepareWorkspace?.(container);
      },
    } satisfies Required<AgentCreationPart>;
  }

  /** When one area fails, the others take back what they have prepared. */
  async prepareContainer(agent: NewAgent): Promise<PreparedContainer> {
    const parts: AgentContainerPart[] = [];
    const undo = async (): Promise<void> => {
      for (const part of [...parts].reverse()) await part.undo?.();
    };

    try {
      for (const hook of this.hooksOf('prepareContainer')) parts.push(await hook.prepareContainer(agent));
    } catch (error) {
      await undo();

      throw error;
    }

    return {
      environment: this.merge(parts.map(({ environment }) => environment)),
      sharedNetworkContainerId: parts.find((part) => part.sharedNetworkContainerId)?.sharedNetworkContainerId,
      capDrop: parts.flatMap(({ capDrop = [] }) => capDrop),
      getRecord: () => this.merge<Partial<StoredAgent>>(parts.map((part) => part.getRecord?.())),
      undo,
    };
  }

  async created(agent: StoredAgent, workspacePath: string): Promise<void> {
    for (const hook of this.hooksOf('created')) await hook.created(agent, workspacePath);
  }

  async beforeStart(agent: StoredAgent): Promise<void> {
    for (const hook of this.hooksOf('beforeStart')) await hook.beforeStart(agent);
  }

  async beforeRestart(agent: StoredAgent): Promise<void> {
    for (const hook of this.hooksOf('beforeRestart')) await hook.beforeRestart(agent);
  }

  async afterStop(agent: StoredAgent): Promise<void> {
    for (const hook of this.hooksOf('afterStop')) await hook.afterStop(agent);
  }

  async beforeRemove(agent: StoredAgent): Promise<void> {
    for (const hook of this.hooksOf('beforeRemove')) await hook.beforeRemove(agent);
  }

  async containerRemoved(agent: StoredAgent): Promise<void> {
    for (const hook of this.hooksOf('containerRemoved')) await hook.containerRemoved(agent);
  }

  listSidecars(agent: StoredAgent): AgentSidecar[] {
    return this.hooksOf('listSidecars').flatMap((hook) => hook.listSidecars(agent));
  }

  async describe(agent: StoredAgent): Promise<AgentDescription> {
    return await this.describeWith(
      this.hooksOf('describe').map((hook) => (described) => hook.describe(described)),
      agent,
    );
  }

  /** In the order of the environments. What can be loaded for all at once is loaded once. */
  async describeAll(agents: readonly StoredAgent[]): Promise<AgentDescription[]> {
    const ids = agents.map(({ id }) => id);
    const describers: AgentDescriber[] = [];

    for (const hook of this.hooksOf('describe')) {
      describers.push((await hook.describeAll?.(ids)) ?? ((agent) => hook.describe(agent)));
    }

    return await Promise.all(agents.map((agent) => this.describeWith(describers, agent)));
  }

  async applyPolicy(change: AgentPolicyChange): Promise<AgentPolicyPart> {
    const parts: AgentPolicyPart[] = [];

    for (const hook of this.hooksOf('applyPolicy')) parts.push(await hook.applyPolicy(change));

    return {
      environment: this.merge(parts.map(({ environment }) => environment)),
      sharedNetworkContainerId: parts.find((part) => part.sharedNetworkContainerId)?.sharedNetworkContainerId,
      capDrop: parts.flatMap(({ capDrop = [] }) => capDrop),
      problem: parts.find(({ problem }) => problem)?.problem,
    };
  }

  configurationApplied(agentId: string, names: AgentContextNames): void {
    for (const hook of this.hooksOf('configurationApplied')) hook.configurationApplied(agentId, names);
  }

  async restoreCredentials(agentId: string, containerId: string): Promise<void> {
    for (const hook of this.hooksOf('restoreCredentials')) await hook.restoreCredentials(agentId, containerId);
  }

  async reattach(agentId: string): Promise<void> {
    for (const hook of this.hooksOf('reattach')) await hook.reattach(agentId);
  }

  private async describeWith(describers: readonly AgentDescriber[], agent: StoredAgent): Promise<AgentDescription> {
    const parts: AgentDescription[] = [];

    for (const describe of describers) parts.push(await describe(agent));

    return this.merge(parts);
  }

  private merge<T extends object>(parts: readonly (T | undefined)[]): T {
    return Object.assign({}, ...parts);
  }

  private hooksOf<Step extends AgentLifecycleStep>(step: Step): HookWith<Step>[] {
    const hooks = this.listAll();

    return AGENT_LIFECYCLE_ORDER[step].flatMap((key) =>
      hooks.filter((hook): hook is HookWith<Step> => hook.key === key && !!hook[step]),
    );
  }

  /** Found at the first use. The areas behind the hooks need the environments themselves. */
  private listAll(): readonly AgentLifecycleHook[] {
    this.hooks ??= this.listComplete();

    return this.hooks;
  }

  private listComplete(): readonly AgentLifecycleHook[] {
    const application = this.moduleRef.get<AgentLifecycleHookSource>(AGENT_LIFECYCLE_HOOK_SOURCE, { strict: false });
    const hooks = [
      ...application.listHooks(),
      ...this.registrations.contributions(AGENT_LIFECYCLE_HOOKS).map(({ value }) => value),
    ];

    for (const step of Object.keys(AGENT_LIFECYCLE_ORDER) as AgentLifecycleStep[]) {
      const expected = [...AGENT_LIFECYCLE_ORDER[step]].sort().join(', ');
      const registered = hooks
        .filter((hook) => hook[step])
        .map(({ key }) => key)
        .sort()
        .join(', ');

      if (registered !== expected) {
        throw new Error(
          `The step "${step}" of environments needs: ${expected || 'nobody'}. It has: ${registered || 'nobody'}`,
        );
      }
    }

    return hooks;
  }
}
