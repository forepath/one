import type { AgentLifecycleHook } from './types/agent-lifecycle.types';
import type { AgentResponseDto } from './types/agent-response.types';
import type {
  EnvironmentProgressBroadcaster,
  EnvironmentProgressRun,
  StartEnvironmentProgressOptions,
} from './types/environment-progress-run.types';
import type { StoredAgent } from './types/stored-agent.types';

export interface AgentsApi {
  findById(id: string): Promise<StoredAgent | null>;
  /** Throws (404) when there is none. */
  getById(id: string): Promise<StoredAgent>;
  findByName(name: string): Promise<StoredAgent | null>;
  listByIds(ids: string[]): Promise<StoredAgent[]>;
  listWithContainers(): Promise<StoredAgent[]>;
  listWithEgressGuards(): Promise<StoredAgent[]>;
  /** For the columns of the calling area only. */
  update(id: string, change: Partial<StoredAgent>): Promise<StoredAgent>;
  verifyCredentials(id: string, password: string): Promise<boolean>;
  /** Id of the session that belongs to a chat. `null` when there is none, or only one of an earlier container. */
  findAssistantSessionId(agentId: string, containerId: string, resumeSessionSuffix?: string): Promise<string | null>;
  saveAssistantSession(
    agentId: string,
    containerId: string,
    sessionId: string,
    resumeSessionSuffix?: string,
  ): Promise<void>;
  clearAssistantSession(agentId: string, resumeSessionSuffix?: string): Promise<void>;
}

export interface AgentDetailsApi {
  /** Throws (404) when there is none. */
  getDetails(id: string): Promise<AgentResponseDto>;
}

export interface EnvironmentProgressApi {
  start(options: StartEnvironmentProgressOptions): EnvironmentProgressRun;
  /** Gets every change. There is only one. */
  registerBroadcaster(broadcaster: EnvironmentProgressBroadcaster): void;
}

/** What is left to do after the container of an environment was restarted or replaced. */
export interface AgentRuntimeApi {
  invalidateConnections(agentId: string): void;
  /** `false` when the assistant does not get ready. */
  waitForHealthy(agentId: string, containerId: string): Promise<boolean>;
  restoreCredentials(agentId: string, containerId: string): Promise<void>;
  reattach(agentId: string): Promise<void>;
}

export interface AgentLifecycleHookSource {
  listHooks(): readonly AgentLifecycleHook[];
}
