import {
  DeploymentConnectionsFacade,
  deploymentConnectionsReducer,
  loadDeploymentConnections$,
  createDeploymentConnection$,
  updateDeploymentConnection$,
  deleteDeploymentConnection$,
  reloadDeploymentConnectionsAfterWrite$,
  testDeploymentConnection$,
  WorkspaceDeploymentsFacade,
  workspaceDeploymentsReducer,
  loadDeploymentWorkflows$,
  loadDeploymentWorkflow$,
  createDeploymentWorkflow$,
  updateDeploymentWorkflow$,
  deleteDeploymentWorkflow$,
  reloadDeploymentWorkflowsAfterDelete$,
  approveDeploymentWorkflow$,
  reloadDeploymentWorkflowAfterApprovalConflict$,
  triggerDeploymentWorkflow$,
  syncDeploymentWorkflow$,
  reloadDeploymentRunsAfterSync$,
  loadDeploymentRuns$,
  loadDeploymentRun$,
  loadDeploymentRunLogs$,
  cancelDeploymentRun$,
  loadDeploymentConnectionOptions$,
} from '@forepath/agenstra/frontend/data-access-agent-console';
import { authGuard } from '@forepath/identity/frontend';
import { provideState } from '@ngrx/store';

import { ticketsRequireActiveClientGuard } from '../guards/tickets-require-active-client.guard';
import type { ConsoleParts } from '../types/console-parts.types';

/** What the area `deployments` adds to the console. */
export function createDeploymentsParts(): ConsoleParts {
  return {
    pages: [
      {
        path: 'pipelines/:clientId',
        canActivate: [authGuard, ticketsRequireActiveClientGuard],
        loadComponent: () =>
          import('../deployments/deployments-board/deployments-board.component').then(
            (m) => m.DeploymentsBoardComponent,
          ),
        title: $localize`:@@featureAgentConsole-deploymentsTitle:Pipelines :: Agenstra`,
      },
      {
        path: 'pipelines',
        canActivate: [authGuard, ticketsRequireActiveClientGuard],
        loadComponent: () =>
          import('../deployments/deployments-board/deployments-board.component').then(
            (m) => m.DeploymentsBoardComponent,
          ),
        title: $localize`:@@featureAgentConsole-deploymentsTitle:Pipelines :: Agenstra`,
      },
    ],
    connections: [
      {
        path: 'deployments',
        loadComponent: () =>
          import(
            '../connections/deployment-connections/deployment-connections-admin/deployment-connections-admin.component'
          ).then((m) => m.DeploymentConnectionsAdminComponent),
        title: $localize`:@@featureAgentConsole-deploymentConnectionsTitle:CI/CD connections :: Agenstra`,
      },
    ],
    providers: [
      WorkspaceDeploymentsFacade,
      DeploymentConnectionsFacade,
      provideState('workspaceDeployments', workspaceDeploymentsReducer),
      provideState('deploymentConnections', deploymentConnectionsReducer),
    ],
    effects: {
      loadDeploymentWorkflows$,
      loadDeploymentWorkflow$,
      createDeploymentWorkflow$,
      updateDeploymentWorkflow$,
      deleteDeploymentWorkflow$,
      reloadDeploymentWorkflowsAfterDelete$,
      approveDeploymentWorkflow$,
      reloadDeploymentWorkflowAfterApprovalConflict$,
      triggerDeploymentWorkflow$,
      syncDeploymentWorkflow$,
      reloadDeploymentRunsAfterSync$,
      loadDeploymentRuns$,
      loadDeploymentRun$,
      loadDeploymentRunLogs$,
      cancelDeploymentRun$,
      loadDeploymentConnectionOptions$,
      loadDeploymentConnections$,
      createDeploymentConnection$,
      updateDeploymentConnection$,
      deleteDeploymentConnection$,
      reloadDeploymentConnectionsAfterWrite$,
      testDeploymentConnection$,
    },
  };
}
