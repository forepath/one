import {
  createEnvironmentVariable$,
  deleteAllEnvironmentVariables$,
  deleteEnvironmentVariable$,
  deleteWorkspaceConfigurationOverride$,
  EnvFacade,
  envReducer,
  loadEnvironmentVariables$,
  loadEnvironmentVariablesBatch$,
  loadEnvironmentVariablesCount$,
  loadWorkspaceConfigurationOverrides$,
  reloadWorkspaceConfigurationAfterMutation$,
  environmentProgressReducer,
  loadEnvironmentProgress$,
  loadEnvironmentProgressOnClientSelected$,
  reloadAgentsOnEnvironmentCreated$,
  reloadAgentsRailOnEnvironmentCreated$,
  routeEnvironmentProgressEvents$,
  updateEnvironmentVariable$,
  upsertWorkspaceConfigurationOverride$,
  WorkspaceConfigFacade,
  workspaceConfigReducer,
} from '@forepath/agenstra/frontend/data-access-agent-console';
import { provideState } from '@ngrx/store';

import type { ConsoleParts } from '../types/console-parts.types';

/** What the area `environments` adds to the console. */
export function createEnvironmentsParts(): ConsoleParts {
  return {
    providers: [
      EnvFacade,
      WorkspaceConfigFacade,
      provideState('env', envReducer),
      provideState('workspaceConfig', workspaceConfigReducer),
      provideState('environmentProgress', environmentProgressReducer),
    ],
    effects: {
      loadEnvironmentProgress$,
      loadEnvironmentProgressOnClientSelected$,
      routeEnvironmentProgressEvents$,
      reloadAgentsOnEnvironmentCreated$,
      reloadAgentsRailOnEnvironmentCreated$,
      loadEnvironmentVariables$,
      loadEnvironmentVariablesBatch$,
      loadEnvironmentVariablesCount$,
      createEnvironmentVariable$,
      updateEnvironmentVariable$,
      deleteEnvironmentVariable$,
      deleteAllEnvironmentVariables$,
      loadWorkspaceConfigurationOverrides$,
      upsertWorkspaceConfigurationOverride$,
      deleteWorkspaceConfigurationOverride$,
      reloadWorkspaceConfigurationAfterMutation$,
    },
  };
}
