import type { AgentContainerPart, AgentCreationPart, NewAgent } from '@agenstra/agents-api';
import type { AgentIsolationSelectionDto, IsolationLevel } from '@agenstra/containers-api';
import type { AgentProvider } from '@forepath/agenstra/backend/util-contributor-host';

/** The isolation of a new environment, checked against what the host can run. */
export interface CreationIsolation {
  level: IsolationLevel;
  /** Name of the Docker runtime. Missing for the default one. */
  runtime?: string;
  selection: AgentIsolationSelectionDto;
}

/** What all areas add to a new environment. */
export type CreationParts = Required<AgentCreationPart>;
/** What all areas have prepared for its container. */
export type PreparedContainer = Omit<Required<AgentContainerPart>, 'sharedNetworkContainerId'> &
  Pick<AgentContainerPart, 'sharedNetworkContainerId'>;

/** Everything that is known before the container exists. */
export interface PlannedAgent {
  agent: NewAgent;
  agentType: string;
  provider: AgentProvider;
  /** Folder in the container that is kept on the host. */
  workspacePath: string;
  /** The same on the host. */
  volumePath: string;
  assistantServerPassword: string;
  isolation: CreationIsolation;
  parts: CreationParts;
}

export interface CreatedContainer {
  containerId: string;
  prepared: PreparedContainer;
}
