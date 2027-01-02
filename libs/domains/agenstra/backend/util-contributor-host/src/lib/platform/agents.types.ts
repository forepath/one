import type { AgentInteractions } from '../assistants/agent-interactions.interface';
import type { AgentProvider } from '../assistants/agent-provider.interface';
import type { AgentHealthOptions } from '../assistants/agent-server.interface';

/** The assistants that are installed. */
export interface AssistantsApi {
  registerProvider(provider: AgentProvider): void;
  /** Unknown types get the default one. Throws (400) when that is not installed either. */
  getProvider(type: string): AgentProvider;
  hasProvider(type: string): boolean;
  getRegisteredTypes(): string[];
}

/** Calls the assistant of an environment, for services that only know the environment. */
export interface AgentAssistantsApi extends Pick<AgentInteractions, 'replyPermission' | 'replyQuestion'> {
  /** Unknown environments get the default assistant, which reports what is missing. */
  getAssistant(agentId: string): Promise<AgentProvider>;
  /** Assistants without a server are ready as soon as their container runs. */
  waitForHealthy(agentId: string, containerId: string, options?: AgentHealthOptions): Promise<void>;
  getAuthorization(agentId: string, containerId: string): Promise<string>;
  /** Every assistant drops what it keeps, so that this needs no database and cannot fail. */
  invalidateConnections(agentId: string): void;
  isToolServerConnected(agentId: string, containerId: string, name: string): Promise<boolean>;
  /** Creates the folder with the configuration of the assistant in a new container, when it has one. */
  ensureConfigurationFolder(containerId: string, agentType: string): Promise<void>;
}
