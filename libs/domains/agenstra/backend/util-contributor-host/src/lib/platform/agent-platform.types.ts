import type {
  EffectiveEgressPolicy,
  PlatformContextMcpWireOptions,
} from '@forepath/agenstra/shared/util-opencode-config';
import type { KeyedFifoQueue } from '@forepath/shared/backend/util-keyed-queue';

import type { AgentObservedEvent, AgentSessionMessageLookup } from '../assistants/agent-observed-event.types';
import type { AgentResponseObject } from '../assistants/agent-provider.interface';
import type { FilterResult } from '../chat-filters/chat-filter.interface';

/** Configuration of the assistant that users have saved for one environment. */
export interface AgentAssistantConfiguration {
  assistantUserConfig?: Record<string, unknown> | null;
  /** Merged over the configuration. */
  assistantUserOverrides?: Record<string, unknown> | null;
  /** Names and values as JSON. */
  assistantUserSecrets?: string | null;
}

/** An environment of the agent manager. */
export interface AgentRecord extends AgentAssistantConfiguration {
  id: string;
  name: string;
  /** Missing while the environment has no container. */
  containerId?: string;
  isolationLevel?: string | null;
  /** Password of the assistant's server in the container. */
  assistantServerPassword?: string;
  updatedAt?: Date;
}

export interface AgentRecordsApi {
  findById(id: string): Promise<AgentRecord | null>;
  update(id: string, change: AgentAssistantConfiguration): Promise<AgentRecord>;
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

export interface AgentContainerCommandOptions {
  user?: string;
}

export interface AgentContainersApi {
  /** Address of a port in the container. Throws `NotFoundException` when the container is gone. */
  resolveContainerHttpBaseUrl(containerId: string, port: number): Promise<string>;
  sendCommandToContainer(
    containerId: string,
    command: string | string[],
    input?: string | string[],
    checkExitCode?: boolean,
    options?: AgentContainerCommandOptions,
  ): Promise<string>;
}

/** Security policy for one environment, as the agent controller sends it. What is missing stays as it is. */
export interface AgentPlatformPolicy {
  egress?: Record<string, unknown>;
  messageFilters?: unknown[];
}

export interface AgentEnvironmentChange {
  /** Secrets of all layers. The proxy and certificate settings are among them. */
  secrets: Record<string, string>;
  /** Variables that the configuration names. Without a value they are removed from the container. */
  variables: { managedKeys: string[]; values: Record<string, string> };
  platformPolicy?: AgentPlatformPolicy;
}

export interface AgentEnvironmentChangeResult {
  ok: boolean;
  /** Nothing is wrong, but it has to be tried again later. */
  defer?: boolean;
  error?: string;
  /** Container after the change. It can be a new one. */
  containerId?: string;
  /** The policy for outgoing connections is not in force. Report it after everything else is applied. */
  egressProblem?: string;
}

/** Names that the assistant loads in every prompt. Values never leave the configuration. */
export interface AgentImplicitContextNames {
  instructions: string[];
  skills: string[];
  mcpServers: string[];
  commands: string[];
  agents: string[];
  plugins: string[];
}

/** One run that applies a configuration. Users see its progress when the container has to restart. */
export interface AgentConfigurationChange {
  /**
   * Applies the security policy and the environment variables, and waits for the assistant when the container was
   * restarted or replaced. Call it before the configuration reaches the assistant.
   */
  applyEnvironment(change: AgentEnvironmentChange): Promise<AgentEnvironmentChangeResult>;
  complete(names: AgentImplicitContextNames): void;
  fail(error: unknown): void;
}

export interface AgentConfigurationChangesApi {
  begin(agentId: string): AgentConfigurationChange;
}

export interface AgentTurnsApi {
  /** Call it when a prompt starts, and the result when it ends. */
  begin(agentId: string, resumeSessionSuffix: string | undefined): () => void;
}

/** Decides which requests of the platform tools answer a prompt of the platform. */
export interface AgentToolCallsApi {
  observe(agentId: string, event: AgentObservedEvent): void;
  /** Only for the message that the contributor has sent itself and found again in the session. */
  registerPromptRoot(agentId: string, sessionId: string, messageId: string, promptText: string): void;
  registerMessageLookup(agentId: string, lookup: AgentSessionMessageLookup): void;
}

/** The MCP server with the tools of the platform, which runs in the container. */
export interface PlatformToolServerApi {
  /** `null` when the container cannot run it. */
  buildWireOptions(agentId: string, containerId: string): Promise<PlatformContextMcpWireOptions | null>;
  /** Forget whether the assistant was connected to it. */
  invalidate(agentId: string): void;
}

export interface AgentEgressState {
  status: 'inactive' | 'active' | 'failed';
  mode: EffectiveEgressPolicy['mode'];
  guardContainerId: string | null;
  policyRevision: string | null;
  appliedAt: Date | null;
  lastError: string | null;
}

export interface AgentEgressApi {
  describeAgent(agentId: string): Promise<AgentEgressState>;
}

export interface AgentEventsApi {
  publish(agentId: string, event: AgentResponseObject): void | Promise<void>;
}

export interface WaitingLinesApi {
  /** Operators see in the status how much work waits in this line. */
  register(name: string, line: Pick<KeyedFifoQueue, 'overview'>): void;
}

/** Rules for messages that administrators have configured for the environment. */
export interface MessageFilterRulesApi {
  evaluate(agentId: string | undefined, message: string, direction: 'incoming' | 'outgoing'): Promise<FilterResult>;
}
