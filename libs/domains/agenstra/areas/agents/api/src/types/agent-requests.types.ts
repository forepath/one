import type { IsolationLevel } from '@agenstra/containers-api';

import type { GitRepositorySetupMode } from '../constants/agents.constants';

/** What a new environment should be like, after the checks of the request. */
export interface AgentCreationRequest {
  name: string;
  description?: string;
  handoffProfile?: string;
  agentType?: string;
  gitRepositorySetupMode?: GitRepositorySetupMode;
  gitRepositoryUrl?: string;
  egressPolicy?: Record<string, unknown>;
  isolationLevel?: IsolationLevel;
  capabilityRevision?: string;
  isolationSelection?: Record<string, unknown>;
}

export interface AgentUpdateRequest {
  name?: string;
  description?: string;
  handoffProfile?: string;
  agentType?: string;
}
