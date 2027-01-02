import { areaToken } from '@forepath/shared/shared/util-contributor-contract';

import type { SearchIndexApi } from '../search/search-records.interface';

import type {
  AgentManagerApi,
  ConfigurationNoticesApi,
  EnvironmentFilesApi,
  WorkspaceAccessApi,
  WorkspaceEnvironmentsApi,
  WorkspacesApi,
} from './workspace-platform.types';

/** What contributors can inject from the agent controller to work with workspaces and their environments. */
export const WORKSPACE_ACCESS = areaToken<WorkspaceAccessApi>('agenstra', 'workspace-access');
export const WORKSPACES = areaToken<WorkspacesApi>('agenstra', 'workspaces');
export const WORKSPACE_ENVIRONMENTS = areaToken<WorkspaceEnvironmentsApi>('agenstra', 'workspace-environments');
export const AGENT_MANAGER = areaToken<AgentManagerApi>('agenstra', 'agent-manager');
export const ENVIRONMENT_FILES = areaToken<EnvironmentFilesApi>('agenstra', 'environment-files');
export const CONFIGURATION_NOTICES = areaToken<ConfigurationNoticesApi>('agenstra', 'configuration-notices');
export const SEARCH_INDEX = areaToken<SearchIndexApi>('agenstra', 'search-index');
