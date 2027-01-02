import { areaApi } from '@forepath/shared/shared/util-contributor-contract';

import type {
  AgentManagerApi,
  AgentManagerSocketsApi,
  AgentManagerStatesApi,
  EnvironmentRequestsApi,
  WorkspaceAccessApi,
  WorkspaceAdministrationApi,
  WorkspaceAgentsApi,
  WorkspaceIsolationApi,
  WorkspacesApi,
} from './workspaces.api';

export const WORKSPACES = areaApi<WorkspacesApi>('workspaces', 1, 'records');
export const WORKSPACE_ACCESS = areaApi<WorkspaceAccessApi>('workspaces', 1, 'access');
export const WORKSPACE_ADMINISTRATION = areaApi<WorkspaceAdministrationApi>('workspaces', 1, 'administration');
export const WORKSPACE_AGENTS = areaApi<WorkspaceAgentsApi>('workspaces', 1, 'agents');
export const WORKSPACE_ISOLATION = areaApi<WorkspaceIsolationApi>('workspaces', 1, 'isolation');
export const AGENT_MANAGER = areaApi<AgentManagerApi>('workspaces', 1, 'agent-manager');
export const AGENT_MANAGER_SOCKETS = areaApi<AgentManagerSocketsApi>('workspaces', 1, 'agent-manager-sockets');
export const AGENT_MANAGER_STATES = areaApi<AgentManagerStatesApi>('workspaces', 1, 'agent-manager-states');
/** Contributors use `AGENT_MANAGER` of the host API, which is the same object. */
export const ENVIRONMENT_REQUESTS = areaApi<EnvironmentRequestsApi>('workspaces', 1, 'environment-requests');

export type * from './workspaces.api';
export * from './constants/agent-manager.constants';
export * from './constants/workspace-events.constants';
export * from './constants/workspace-hooks.tokens';
export * from './constants/workspace-notices.constants';
export type * from './types/agent-manager-call.types';
export type * from './types/isolation-plan.types';
export type * from './types/workspace-events.types';
export type * from './types/workspace-hooks.types';
export type * from './types/workspace.types';
export * from './utils/agent-manager-messages.utils';
export * from './utils/isolation-failure.utils';
