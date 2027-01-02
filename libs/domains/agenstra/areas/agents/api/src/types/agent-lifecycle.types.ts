import type { AgentCreationRequest } from './agent-requests.types';
import type { AgentResponseDto } from './agent-response.types';
import type { StoredAgent } from './stored-agent.types';

/** An environment that is being created. Its id is fixed, but it is neither stored nor does it have a container. */
export interface NewAgent {
  id: string;
  request: AgentCreationRequest;
}

/** The container that was just started for a new environment. */
export interface NewAgentContainer {
  containerId: string;
  agentType: string;
  /** Folder in the container in which the assistant works. */
  repositoryPath: string;
}

/** What an area adds to a new environment. */
export interface AgentCreationPart {
  /** Variables of the container. Those of the assistant win. Read right before the container is created. */
  getEnvironment?(): Record<string, string | undefined>;
  /** Ports that the agent manager has to reach in the container. */
  ports?: readonly number[];
  /** Columns that belong to the area. */
  record?: Partial<StoredAgent>;
  /** Fills the folder of the environment. An error ends the creation, and the container is removed. */
  prepareWorkspace?(container: NewAgentContainer): Promise<void>;
}

/** What has to be there before the container of a new environment exists. */
export interface AgentContainerPart {
  /** Variables of the container that nobody can replace. */
  environment?: Record<string, string>;
  /** The container gets no network of its own but that of this one. */
  sharedNetworkContainerId?: string;
  capDrop?: readonly string[];
  /** Columns that belong to the area, asked for when the environment is stored. */
  getRecord?(): Partial<StoredAgent>;
  /** Takes everything back when the environment cannot be created. Errors must not leave it. */
  undo?(): Promise<void>;
}

/** What an area knows about an environment for API clients. */
export type AgentDescription = Partial<Pick<AgentResponseDto, 'chats' | 'primaryChatId' | 'egress'>>;
export type AgentDescriber = (agent: StoredAgent) => Promise<AgentDescription>;

/** Security policy for one environment, as the agent controller sends it. What is missing stays as it is. */
export interface AgentPolicyChange {
  agent: StoredAgent;
  egress?: Record<string, unknown>;
  messageFilters?: unknown[];
  /** Secrets of all layers of the configuration. The proxy and certificate settings are among them. */
  secrets: Record<string, string>;
}

/** What a policy means for the container. */
export interface AgentPolicyPart {
  /** Replaces the variables of the configuration. Without a value they are removed from the container. */
  environment?: Record<string, string | undefined>;
  /** The container has to be replaced by one in the network of this one. */
  sharedNetworkContainerId?: string;
  capDrop?: readonly string[];
  /** Why the policy is not in force. The rest of the configuration is applied anyway. */
  problem?: string;
}

/** Names that the assistant loads in every prompt. */
export interface AgentContextNames {
  instructions: string[];
  skills: string[];
  mcpServers: string[];
  commands: string[];
  agents: string[];
  plugins: string[];
}

/** An additional container of an environment, and the name it should have. */
export interface AgentSidecar {
  containerId: string;
  name: string;
}

/**
 * What an area does when something happens to an environment. The areas are called one after the other, in the order of
 * `AGENT_LIFECYCLE_ORDER`. An error ends the action: when `beforeStart` fails, the container is not started. An area
 * whose step may fail catches the error itself.
 */
export interface AgentLifecycleHook {
  /** Key of the area. */
  readonly key: string;
  /** Checks the request before anything is created. */
  planCreation?(agent: NewAgent): AgentCreationPart;
  /** The container is only created when this has worked. */
  prepareContainer?(agent: NewAgent): Promise<AgentContainerPart>;
  /** The environment is stored and its assistant is ready. An error removes it again. */
  created?(agent: StoredAgent, workspacePath: string): Promise<void>;
  /** The container is only started when this has worked. */
  beforeStart?(agent: StoredAgent): Promise<void>;
  /** The same for a restart, also for the one of all containers when the agent manager starts. */
  beforeRestart?(agent: StoredAgent): Promise<void>;
  /** Also called for environments without a container. */
  afterStop?(agent: StoredAgent): Promise<void>;
  beforeRemove?(agent: StoredAgent): Promise<void>;
  /** The container is gone, or could not be removed. The environment is still stored. */
  containerRemoved?(agent: StoredAgent): Promise<void>;
  listSidecars?(agent: StoredAgent): AgentSidecar[];
  describe?: AgentDescriber;
  /** Loads what is needed for a list at once. The result takes the place of `describe`. */
  describeAll?(agentIds: string[]): Promise<AgentDescriber>;
  applyPolicy?(change: AgentPolicyChange): Promise<AgentPolicyPart>;
  /** The assistant has the new configuration. Nobody waits for what follows from that. */
  configurationApplied?(agentId: string, names: AgentContextNames): void;
  /** The container was replaced, or its variables have changed. */
  restoreCredentials?(agentId: string, containerId: string): Promise<void>;
  /** The container was restarted or replaced. Connections to its processes are lost. */
  reattach?(agentId: string): Promise<void>;
}

export type AgentLifecycleStep = Exclude<keyof AgentLifecycleHook, 'key'>;
